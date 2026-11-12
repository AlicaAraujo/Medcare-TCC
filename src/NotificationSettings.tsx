import React, { useEffect, useState } from 'react';
import { AppState, Linking, View, Text } from 'react-native';
import { BellRing, Settings } from 'lucide-react-native';
import { notificationPermission } from './notifications';
import { Button, Notice, styles as s } from './ui';

export function NotificationSettings({ busy, onTest }: { busy: boolean; onTest: () => Promise<void> }) {
  const [permission, setPermission] = useState('loading');
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    const refresh = () => notificationPermission().then(value => {
      if (mounted) setPermission(value);
    }).catch(() => { if (mounted) setPermission('unknown'); });
    void refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { mounted = false; listener.remove(); };
  }, []);
  return <View style={{ gap: 12 }}>
    <Text style={s.subtitle}>Neste aparelho</Text>
    <Text style={s.body}>{permission === 'granted' ? 'Notificações permitidas.' : permission === 'denied'
      ? 'Notificações bloqueadas nas configurações do celular.' : permission === 'loading'
      ? 'Verificando permissão...' : 'Permita as notificações para receber seus lembretes.'}</Text>
    <Button title="Testar notificação" icon={BellRing} secondary busy={busy} onPress={async () => {
      setError('');
      try { await onTest(); }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível agendar o teste.'); }
      finally { setPermission(await notificationPermission().catch(() => 'unknown')); }
    }}/>
    {permission === 'denied' && <Button title="Abrir configurações" icon={Settings} secondary disabled={busy}
      onPress={() => { void Linking.openSettings().catch(() => setError('Abra as configurações do celular e permita notificações para o MedCare.')); }}/>}
    {!!error && <Notice text={error} error/>}
  </View>;
}
