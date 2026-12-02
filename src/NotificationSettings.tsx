import { useEffect, useState } from 'react';
import { AppState, Linking, View, Text } from 'react-native';
import { BellOff, BellRing, Settings } from 'lucide-react-native';
import {
  notificationPermission,
  notificationChannelFallback,
  repeatCoverage,
  alarmPermission,
  openAlarmSettings,
  openFullScreenSettings,
  androidAlarms,
  installationMessage,
} from './notifications';
import { Button, Icon, Notice, styles as s } from './ui';
import { colors as c } from './theme';

export function NotificationSettings({
  busy,
  onTest,
  repeat = false,
  revision = 0,
}: {
  busy: boolean;
  onTest: () => Promise<void>;
  repeat?: boolean;
  revision?: number;
}) {
  const [permission, setPermission] = useState('loading');
  const [error, setError] = useState('');
  const [defaultChannel, setDefaultChannel] = useState(notificationChannelFallback);
  const [coverage, setCoverage] = useState<Date | null>(null);
  const [alarmStatus, setAlarmStatus] = useState('loading');
  useEffect(() => {
    let mounted = true;
    const refresh = () =>
      Promise.all([notificationPermission(), repeatCoverage().catch(() => null), alarmPermission()])
        .then(([value, until, alarmValue]) => {
          if (mounted) {
            setPermission(value);
            setAlarmStatus(alarmValue);
            setCoverage(until);
            setDefaultChannel(notificationChannelFallback());
          }
        })
        .catch(() => {
          if (mounted) setPermission('unknown');
        });
    void refresh();
    // A permissão pode ter mudado enquanto a pessoa estava nas configurações do celular.
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      mounted = false;
      listener.remove();
    };
  }, [revision]);
  return (
    <View style={{ gap: 12, padding: 18, borderWidth: 1, borderColor: c.border, borderRadius: 14 }}>
      <View style={s.row}>
        <Icon
          icon={permission === 'denied' ? BellOff : BellRing}
          color={permission === 'granted' ? c.success : c.muted}
        />
        <Text style={s.subtitle}>Neste aparelho</Text>
      </View>
      <Text style={s.body}>
        {permission === 'granted'
          ? 'Notificações permitidas.'
          : permission === 'denied'
            ? 'Notificações bloqueadas nas configurações do celular.'
            : permission === 'loading'
              ? 'Verificando permissão...'
              : permission === 'unavailable'
                ? installationMessage
                : permission === 'unknown'
                  ? 'Não conseguimos verificar a permissão. Confira as configurações do celular.'
                  : 'Permita as notificações para receber seus lembretes.'}
      </Text>
      {androidAlarms && permission !== 'unavailable' && (
        <>
          <Text style={s.caption}>
            {alarmStatus === 'granted'
              ? 'Alarmes exatos permitidos.'
              : 'Permita alarmes exatos para tocar no horário escolhido.'}
          </Text>
          {alarmStatus !== 'granted' && (
            <Button
              title="Permitir alarmes exatos"
              icon={Settings}
              secondary
              onPress={() => {
                void openAlarmSettings().catch(() =>
                  setError(
                    'Abra Configurações > Aplicativos > Acesso especial > Alarmes e lembretes e selecione MedCare.',
                  ),
                );
              }}
            />
          )}
          <Button
            title="Configurar tela cheia"
            icon={Settings}
            secondary
            onPress={() => {
              void openFullScreenSettings().catch(() =>
                setError(
                  'Nas configurações do Android, procure alertas em tela cheia e permita o MedCare.',
                ),
              );
            }}
          />
          <Text style={s.caption}>
            Permita a tela cheia para abrir o alarme com o celular bloqueado. Com a tela em uso, o
            Android pode mostrar um aviso no topo. O som se repete por até dois minutos ou até você
            fechar ou responder ao alarme.
          </Text>
        </>
      )}
      {defaultChannel && (
        <Notice text="Os avisos usam o canal padrão deste aplicativo. O som e a vibração seguem as configurações desse canal no Android." />
      )}
      {repeat && (
        <Text style={s.caption}>
          {coverage
            ? `Há repetições agendadas até ${coverage.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}. `
            : 'Ainda não há repetições agendadas. '}
          Abra o app regularmente para renovar os avisos extras. O limite depende da quantidade de
          lembretes do aparelho.
        </Text>
      )}
      <Button
        title="Testar alarme"
        icon={BellRing}
        secondary
        busy={busy}
        disabled={permission === 'unavailable'}
        onPress={async () => {
          setError('');
          try {
            await onTest();
          } catch (failure) {
            setError(
              failure instanceof Error ? failure.message : 'Não foi possível agendar o teste.',
            );
          } finally {
            setPermission(await notificationPermission().catch(() => 'unknown'));
            setDefaultChannel(notificationChannelFallback());
          }
        }}
      />
      {permission !== 'unavailable' &&
        ((permission !== 'granted' && permission !== 'loading') || !!error || defaultChannel) && (
          <Button
            title="Abrir configurações"
            icon={Settings}
            secondary
            disabled={busy}
            onPress={() => {
              void Linking.openSettings().catch(() =>
                setError(
                  'Abra as configurações do celular e permita as notificações deste aplicativo.',
                ),
              );
            }}
          />
        )}
      {!!error && <Notice text={error} error />}
    </View>
  );
}
