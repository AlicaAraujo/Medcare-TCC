import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Bell, ChevronRight, CircleHelp, Info, type LucideIcon } from 'lucide-react-native';
import { SoundControls } from './ReminderControls';
import { NotificationSettings } from './NotificationSettings';
import { notificationsSupported } from './notifications';
import type { ReminderPreferences } from './reminderPreferences';
import { Icon, Notice, Page, styles as ui } from './ui';
import { colors as c } from './theme';
import appConfig from '../app.json';

export function SettingsScreen({
  preferences,
  busy,
  disabled,
  onChange,
  onTest,
  onBack,
  onReminders,
  notificationRevision,
}: {
  preferences: ReminderPreferences;
  busy: boolean;
  disabled: boolean;
  onChange: (value: ReminderPreferences) => void;
  onTest: () => Promise<void>;
  onBack: () => void;
  onReminders: () => void;
  notificationRevision: number;
}) {
  const [section, setSection] = useState<'settings' | 'help' | 'about'>('settings');
  if (section === 'help')
    return (
      <Page
        title="Ajuda"
        subtitle="Conheça os recursos do MedCare"
        onBack={() => setSection('settings')}
      >
        <Answer
          title="Como organizo meus medicamentos?"
          text="Em Remédios, toque em Adicionar medicamento. Informe o nome, a quantidade e o horário. Depois, use Editar ou Excluir diretamente na lista."
        />
        <Answer
          title="Como registro uma dose?"
          text="No Início, abra a dose e escolha Tomei esta dose ou Não tomei esta dose. Confira os dados antes de confirmar. O registro aparece no Histórico."
        />
        <Answer
          title="Como pauso os lembretes?"
          text="Em Lembretes, desative Lembretes gerais. Seus medicamentos e as escolhas individuais continuam salvos. Ative novamente quando quiser retomar os avisos."
        />
        <Answer
          title="Como funcionam as repetições?"
          text="Ative Repetir alerta e escolha o intervalo e o número de repetições. Registrar a dose encerra os avisos extras dessa dose no aparelho em uso. Os avisos extras são preparados para os próximos dias, dentro do limite do celular; abra o app regularmente para renová-los. O aviso diário principal continua agendado."
        />
        <Answer
          title="Por que o aviso não chegou?"
          text="Confira os lembretes gerais, a opção do medicamento e a permissão de notificações. Verifique também o modo silencioso e as restrições de bateria do celular. No navegador, você organiza sua rotina; os avisos são entregues pelo aplicativo no celular."
        />
        <Answer
          title="Minhas preferências ficam salvas?"
          text="Sim, as preferências de lembretes ficam na sua conta. Depois de alterá-las em outro dispositivo, reabra o app do celular com internet para atualizar os avisos. Sair da conta desativa os avisos daquele aparelho."
        />
      </Page>
    );
  if (section === 'about')
    return (
      <Page title="Sobre o aplicativo" onBack={() => setSection('settings')}>
        <Text style={ui.title}>MedCare</Text>
        <Text style={ui.body}>
          Um aplicativo para organizar medicamentos, acompanhar doses e configurar lembretes em uma
          rotina mais simples.
        </Text>
        <Text style={ui.body}>
          Desenvolvido por Alícia Oliveira Araújo como projeto de Trabalho de Conclusão de Curso.
        </Text>
        <Text style={ui.caption}>Versão {appConfig.expo.version}</Text>
        <Answer
          title="Seus dados"
          text="Os medicamentos e registros ficam associados à sua conta. O app guarda uma cópia local para consulta quando faltar conexão. Ao sair, essa cópia é apagada e os lembretes do aparelho são cancelados."
        />
      </Page>
    );
  return (
    <Page title="Configurações" subtitle="Deixe os lembretes do seu jeito" onBack={onBack}>
      <Text accessibilityRole="header" style={ui.subtitle}>
        Notificações
      </Text>
      <SoundControls value={preferences} disabled={disabled} onChange={onChange} />
      {notificationsSupported ? (
        <NotificationSettings
          busy={busy}
          onTest={onTest}
          repeat={preferences.enabled && preferences.repeat}
          revision={notificationRevision}
        />
      ) : (
        <Notice text="Suas preferências ficam salvas na conta. Os avisos chegam pelo aplicativo no celular, com as notificações permitidas." />
      )}
      <SettingsLink
        title="Horários e repetição"
        subtitle="Pausar lembretes e ajustar novos avisos"
        icon={Bell}
        onPress={onReminders}
      />
      <SettingsLink
        title="Ajuda"
        subtitle="Dúvidas sobre o uso do aplicativo"
        icon={CircleHelp}
        onPress={() => setSection('help')}
      />
      <SettingsLink
        title="Sobre o aplicativo"
        subtitle="Informações do projeto e dos seus dados"
        icon={Info}
        onPress={() => setSection('about')}
      />
    </Page>
  );
}
function Answer({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={ui.subtitle}>
        {title}
      </Text>
      <Text style={ui.body}>{text}</Text>
    </View>
  );
}
function SettingsLink({
  title,
  subtitle,
  icon,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        ui.row,
        {
          padding: 16,
          borderRadius: 15,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: pressed ? c.primaryLight : c.surface,
        },
      ]}
    >
      <Icon icon={icon} />
      <View style={ui.grow}>
        <Text style={ui.subtitle}>{title}</Text>
        <Text style={ui.body}>{subtitle}</Text>
      </View>
      <Icon icon={ChevronRight} size={20} />
    </Pressable>
  );
}
