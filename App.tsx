import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, KeyboardAvoidingView, Platform, Pressable,
  SafeAreaView, StyleSheet, Switch, Text, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  Bell, BellOff, CalendarDays, Check, CircleCheck, Clock3, History as HistoryIcon,
  House, LogOut, Pencil, Pill, Plus, RefreshCw, ShieldCheck, Trash2, UserRound, X,
  type LucideIcon,
} from 'lucide-react-native';
import type { User } from '@supabase/supabase-js';
import { AuthScreen } from './src/AuthScreen';
import { useAuth } from './src/auth';
import { supabase } from './src/supabase';
import { clearCache, readCache, writeCache } from './src/database';
import {
  archiveMedication, loadAccount, recordDose, saveMedication, setReminder, type Snapshot,
} from './src/repository';
import { cancelDoseSnoozes, cancelMedication, clearNotifications, notificationsSupported, scheduleSnooze, scheduleTestNotification, syncNotifications } from './src/notifications';
import { NotificationSettings } from './src/NotificationSettings';
import { localDate, startDate, validateMedication, type MedicationDraft } from './src/domain';
import type { DoseLogWithMedication, DoseStatus, Medication } from './src/types';
import { colors as c } from './src/theme';
import {
  Brand, Button, Dialog, Empty, Field, Icon, IconButton, Notice, Page, Transition,
  styles as ui, type DialogState,
} from './src/ui';

type Screen = 'home' | 'meds' | 'details' | 'form' | 'dose' | 'history' | 'reminders' | 'profile';
const tabs: { key: Screen; label: string; icon: LucideIcon }[] = [
  { key: 'home', label: 'Início', icon: House },
  { key: 'meds', label: 'Remédios', icon: Pill },
  { key: 'history', label: 'Histórico', icon: HistoryIcon },
  { key: 'reminders', label: 'Lembretes', icon: Bell },
  { key: 'profile', label: 'Perfil', icon: UserRound },
];
const emptySnapshot: Snapshot = { medications: [], logs: [] };

export default function App() {
  const auth = useAuth();
  return <SafeAreaView style={ui.app}><StatusBar style="dark"/>
    <View style={ui.frame}>
      {!!auth.error && <View style={[s.banner, ui.row]}>
        <View style={ui.grow}><Notice text={auth.error} error/></View>
        <IconButton icon={X} label="Fechar aviso" onPress={auth.dismissError}/>
      </View>}
      {auth.loading ? <View style={s.loading}><ActivityIndicator color={c.primary}/><Text style={ui.body}>Abrindo sua conta...</Text></View>
        : !auth.session || auth.recovery
          ? <AuthScreen recovery={auth.recovery} finishRecovery={auth.finishRecovery}/>
          : <AccountApp key={auth.session.user.id} user={auth.session.user}/>}
    </View>
  </SafeAreaView>;
}

function AccountApp({ user }: { user: User }) {
  const [screen, setScreen] = useState<Screen>('home');
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState('');
  const [success, setSuccess] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [date, setDate] = useState(localDate());
  const [profileName, setProfileName] = useState(String(user.user_metadata.full_name ?? ''));
  const actionLock = useRef(false);
  const alive = useRef(true);
  const logoutInProgress = useRef(false);
  const notificationQueue = useRef(Promise.resolve());
  const selected = snapshot.medications.find(m => m.id === selectedId) ?? null;
  const active = snapshot.medications.filter(m => m.active);
  const statusFor = (id: number): DoseStatus =>
    snapshot.logs.find(log => log.medicationId === id && log.scheduledDate === date)?.status ?? 'pending';

  const applySnapshot = useCallback((next: Snapshot) => {
    if (!alive.current || logoutInProgress.current) return;
    setSnapshot(next);
    try { writeCache(user.id, next); } catch { /* Remote data remains the source of truth. */ }
    notificationQueue.current = notificationQueue.current.then(async () => {
      if (!alive.current || logoutInProgress.current) return;
      try {
        const permitted = await syncNotifications(user.id, next.medications);
        if (!permitted && notificationsSupported && alive.current) setNotice('Permita notificações nas configurações do celular para receber os lembretes.');
      } catch {
        if (alive.current) setNotice('Seus dados foram salvos, mas os lembretes deste aparelho não puderam ser atualizados.');
      }
    });
  }, [user.id]);

  const refresh = useCallback(async () => {
    const next = await loadAccount(user.id);
    if (!alive.current || logoutInProgress.current) return;
    setOffline(false); setNotice('');
    applySnapshot(next);
  }, [user.id, applySnapshot]);

  useEffect(() => {
    alive.current = true;
    void refresh().catch(() => {
      if (!alive.current) return;
      const cached = readCache(user.id);
      setSnapshot(cached ?? emptySnapshot);
      setOffline(true);
      setNotice(cached ? 'Sem conexão com sua conta. Exibindo os últimos dados salvos neste aparelho.' : 'Não foi possível carregar sua conta. Verifique sua conexão e tente novamente.');
    }).finally(() => { if (alive.current) setLoading(false); });
    const timer = setInterval(() => setDate(localDate()), 30000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        setDate(localDate());
        void refresh().catch(() => { if (alive.current) setOffline(true); });
      }
    });
    return () => {
      alive.current = false;
      clearInterval(timer); subscription.remove();
      notificationQueue.current = notificationQueue.current.then(clearNotifications).catch(() => {});
    };
  }, [refresh, user.id]);

  const navigate = (next: Screen) => { if (!actionLock.current) { setSuccess(''); setScreen(next); } };
  const run = async (operation: () => Promise<void>) => {
    if (actionLock.current) return;
    actionLock.current = true; setBusy(true); setNotice('');
    try { await operation(); }
    catch (error) {
      const message = error instanceof Error && error.message.startsWith('Permita')
        ? error.message : 'Não foi possível concluir. Verifique sua conexão e tente novamente.';
      throw new Error(message);
    } finally { actionLock.current = false; if (alive.current) setBusy(false); }
  };
  const report = (operation: () => Promise<void>) => {
    void run(operation).catch(error => setDialog({ title: 'Não foi possível concluir', message: error.message }));
  };
  const refreshAfterWrite = async (message: string) => {
    try { await refresh(); }
    catch { setOffline(true); setNotice('A alteração foi salva, mas não conseguimos atualizar a lista. Toque em Atualizar.'); }
    setSuccess(message);
  };
  const askLogout = () => setDialog({
    title: 'Sair da sua conta?', message: 'Os lembretes deste aparelho serão desativados. Seus registros continuam salvos na sua conta.',
    confirmLabel: 'Sair', cancelLabel: 'Continuar aqui', onConfirm: () => run(async () => {
      logoutInProgress.current = true;
      await notificationQueue.current;
      try {
        await clearNotifications();
        const { error } = await supabase!.auth.signOut({ scope: 'local' });
        if (error) throw error;
        clearCache(user.id);
      } catch (error) { logoutInProgress.current = false; throw error; }
    }),
  });
  const askArchive = () => {
    if (!selected) return;
    const medication = selected;
    setDialog({
      title: 'Excluir medicamento?', message: `${medication.name} sairá da sua rotina. As doses já registradas serão preservadas.`,
      danger: true, confirmLabel: 'Excluir', cancelLabel: 'Cancelar', onConfirm: () => run(async () => {
        await archiveMedication(user.id, medication.id);
        await cancelMedication(medication.id).catch(() => {});
        await refreshAfterWrite('Medicamento removido da rotina.');
        setScreen('meds'); setSelectedId(null);
      }),
    });
  };
  const askDose = (status: 'taken' | 'missed') => {
    if (!selected) return;
    const medication = selected;
    const scheduledDate = date;
    setDialog({
      title: status === 'taken' ? 'Você tomou esta dose?' : 'Registrar dose não tomada?',
      message: `${medication.name}, ${medication.dosage}, ${medication.quantity}. Horário: ${medication.time}. Confirme apenas o que aconteceu com esta dose.`,
      confirmLabel: 'Confirmar registro', cancelLabel: 'Voltar', onConfirm: () => run(async () => {
        const inserted = await recordDose(user.id, medication, scheduledDate, status);
        await cancelDoseSnoozes(medication.id).catch(() => {});
        await refreshAfterWrite(inserted ? 'Dose registrada com sucesso.' : 'Esta dose já estava registrada. O histórico foi atualizado.');
        setScreen('history');
      }),
    });
  };

  const formSave = async (draft: MedicationDraft) => {
    await run(async () => {
      await saveMedication(user.id, draft);
      await refreshAfterWrite('Medicamento salvo.');
      setScreen('meds'); setSelectedId(null);
      setDialog({ title: draft.id ? 'Alterações salvas' : 'Medicamento cadastrado', message: 'O medicamento já faz parte da sua rotina.', success: true, confirmLabel: 'Continuar' });
    });
  };
  const toggle = (medication: Medication, enabled: boolean) => report(async () => {
    await setReminder(user.id, medication.id, enabled);
    await refreshAfterWrite(enabled ? 'Lembrete ativado.' : 'Lembrete desativado.');
  });
  const currentTab = screen === 'details' || screen === 'form' ? 'meds' : screen === 'dose' ? 'home' : screen;
  return <View style={{ flex: 1 }}>
    <View style={s.topbar}><Brand/><IconButton icon={LogOut} label="Sair da conta" disabled={busy} onPress={askLogout}/></View>
    {!!notice && <View style={s.banner}><Notice text={notice}/></View>}
    {!!success && <View accessibilityLiveRegion="polite" style={s.successBanner}><Icon icon={CircleCheck} size={18} color={c.success}/><Text style={[ui.body, { color: c.success, flex: 1 }]}>{success}</Text></View>}
    {offline && <View style={s.banner}><Button title="Atualizar dados" icon={RefreshCw} secondary busy={busy} onPress={() => report(refresh)}/></View>}
    {loading ? <View style={s.loading}><ActivityIndicator color={c.primary}/><Text style={ui.body}>Carregando sua rotina...</Text></View>
      : <Transition route={screen}>
        {screen === 'home' && <Home medications={active} name={profileName.split(' ')[0] ?? ''} date={date} statusFor={statusFor}
          onOpen={m => { setSelectedId(m.id); navigate('dose'); }} onAdd={() => { setSelectedId(null); navigate('form'); }}
          disabled={busy || offline}/>}
        {screen === 'meds' && <Page title="Seus medicamentos" subtitle={`${active.length} ${active.length === 1 ? 'medicamento na rotina' : 'medicamentos na rotina'}`}>
          <Button title="Adicionar medicamento" icon={Plus} disabled={busy || offline} onPress={() => { setSelectedId(null); navigate('form'); }}/>
          {!active.length ? <Empty icon={Pill} title="Sua lista começa aqui" body="Os medicamentos que você cadastrar aparecerão nesta lista."/>
            : active.map(m => <MedicationRow key={m.id} medication={m} onPress={() => { setSelectedId(m.id); navigate('details'); }}/>)}
        </Page>}
        {screen === 'details' && selected && <Page title={selected.name} subtitle={`${selected.dosage} · ${selected.quantity}`} onBack={() => navigate('meds')}>
          <View style={s.detailMark}><Icon icon={Pill} size={38}/></View>
          <InfoRow label="Horário" value={selected.time}/><InfoRow label="Frequência" value={selected.frequency}/>
          <InfoRow label="Lembrete" value={selected.reminderEnabled ? 'Ativado' : 'Desativado'}/>
          {!!selected.notes && <View style={{ gap: 8 }}><Text style={ui.label}>Observações</Text><Text style={ui.body}>{selected.notes}</Text></View>}
          <Button title="Editar medicamento" icon={Pencil} disabled={busy || offline} onPress={() => navigate('form')}/>
          <Button title="Excluir medicamento" icon={Trash2} disabled={busy || offline} danger onPress={askArchive}/>
        </Page>}
        {screen === 'form' && <MedicationForm key={selectedId ?? 'new'} initial={selected} onBack={() => navigate(selected ? 'details' : 'meds')} onSave={formSave} busy={busy}/>}
        {screen === 'dose' && selected && <Page title="Registro da dose" onBack={() => navigate('home')}>
          <View style={s.doseHero}><View style={s.detailMark}><Icon icon={Clock3} size={36}/></View><Text style={s.doseTime}>{selected.time}</Text>
            <Text style={ui.title}>{selected.name}</Text><Text style={ui.body}>{selected.dosage} · {selected.quantity}</Text>
            <Status status={statusFor(selected.id)}/></View>
          {!!selected.notes && <Notice text={selected.notes}/>}
          {statusFor(selected.id) !== 'pending' ? <Notice text="Esta dose já foi registrada hoje. Consulte o histórico para ver a confirmação."/>
            : <>
              <Button title="Tomei esta dose" icon={Check} disabled={busy || offline} onPress={() => askDose('taken')}/>
              <Button title="Não tomei esta dose" icon={X} secondary disabled={busy || offline} onPress={() => askDose('missed')}/>
              {notificationsSupported && <Button title="Lembrar em 10 minutos" icon={Clock3} secondary disabled={busy || offline} onPress={() => report(async () => {
                await scheduleSnooze(user.id, selected);
                setDialog({ title: 'Lembrete adiado', message: 'Você receberá um novo aviso em 10 minutos.', success: true });
              })}/>}
            </>}
        </Page>}
        {screen === 'history' && <History medications={snapshot.medications} logs={snapshot.logs} date={date}/>}
        {screen === 'reminders' && <Page title="Lembretes" subtitle="Seus horários, no seu ritmo">
          {!notificationsSupported && <Notice text="As preferências são salvas na sua conta. Os avisos são recebidos pelo aplicativo no celular, enquanto sua conta estiver conectada."/>}
          {notificationsSupported && <NotificationSettings busy={busy} onTest={() => run(async () => {
            const task = notificationQueue.current.then(() => scheduleTestNotification(user.id));
            notificationQueue.current = task.catch(() => {});
            await task;
            setDialog({ title: 'Teste agendado', message: 'Aguarde cerca de 10 segundos. O aviso deve aparecer neste aparelho; a entrega depende das permissões e das restrições do sistema.', success: true });
          })}/>}
          {active.length === 0 ? <Empty icon={Bell} title="Nenhum lembrete por enquanto" body="Cadastre um medicamento para definir seu horário."/>
            : active.map(m => <View key={m.id} style={s.listRow}>
              <View style={s.medIcon}><Icon icon={m.reminderEnabled ? Bell : BellOff}/></View>
              <View style={ui.grow}><Text style={ui.subtitle}>{m.name}</Text><Text style={ui.body}>{m.time} · Todos os dias</Text></View>
              <Switch accessibilityLabel={`Lembrete de ${m.name}`} disabled={busy || offline} value={m.reminderEnabled}
                onValueChange={enabled => toggle(m, enabled)} trackColor={{ false: '#D8DEE3', true: c.primary }} thumbColor="white"/>
            </View>)}
        </Page>}
        {screen === 'profile' && <Profile user={user} name={profileName} busy={busy} onSave={async name => {
          await run(async () => {
            const { error } = await supabase!.auth.updateUser({ data: { full_name: name.trim() } });
            if (error) throw error;
            setProfileName(name.trim()); setSuccess('Nome atualizado.');
          });
        }} onLogout={askLogout}/>}
      </Transition>}
    {screen !== 'form' && <View accessibilityRole="tablist" style={s.nav}>
      {tabs.map(tab => <Pressable key={tab.key} accessibilityRole="tab" accessibilityLabel={tab.label}
        accessibilityState={{ selected: currentTab === tab.key, disabled: busy }} disabled={busy}
        onPress={() => navigate(tab.key)} style={({ pressed }) => [s.navItem, pressed && { opacity: 0.6 }]}>
        <View style={[s.navIcon, currentTab === tab.key && { backgroundColor: c.primaryLight }]}><Icon icon={tab.icon} size={22} color={currentTab === tab.key ? c.primary : c.muted}/></View>
        <Text style={[s.navText, currentTab === tab.key && { color: c.primary, fontWeight: '700' }]}>{tab.label}</Text>
      </Pressable>)}
    </View>}
    <Dialog value={dialog} close={() => setDialog(null)}/>
  </View>;
}

function Home({ medications, name, date, statusFor, onOpen, onAdd, disabled }: {
  medications: Medication[]; name: string; date: string; statusFor: (id: number) => DoseStatus;
  onOpen: (medication: Medication) => void; onAdd: () => void; disabled: boolean;
}) {
  const taken = medications.filter(m => statusFor(m.id) === 'taken').length;
  const missed = medications.filter(m => statusFor(m.id) === 'missed').length;
  const pending = medications.length - taken - missed;
  return <Page title={name ? `Olá, ${name}` : 'Sua rotina'} subtitle={new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}>
    <View style={s.summary}>
      <View style={ui.row}><Icon icon={CalendarDays} color={c.success}/><Text style={[ui.subtitle, { color: c.success }]}>Sua rotina de hoje</Text></View>
      <Text style={s.summaryCount}>{taken}<Text style={[ui.subtitle, { color: c.muted }]}> / {medications.length} doses registradas como tomadas</Text></Text>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: medications.length || 1, now: taken }} style={s.progress}>
        <View style={[s.progressFill, { width: `${medications.length ? taken / medications.length * 100 : 0}%` }]}/>
      </View>
    </View>
    <View style={s.stats}>
      {[{ label: 'Tomadas', value: taken, icon: CircleCheck, color: c.success },
        { label: 'Pendentes', value: pending, icon: Clock3, color: c.warning },
        { label: 'Não tomadas', value: missed, icon: X, color: c.danger }].map(stat => <View key={stat.label} style={s.stat}>
          <Icon icon={stat.icon} color={stat.color}/><Text style={s.statNumber}>{stat.value}</Text><Text style={[ui.caption, { textAlign: 'center' }]}>{stat.label}</Text>
        </View>)}
    </View>
    <View style={[ui.row, { justifyContent: 'space-between' }]}><Text style={ui.subtitle}>Medicamentos de hoje</Text><IconButton icon={Plus} label="Adicionar medicamento" disabled={disabled} onPress={onAdd}/></View>
    {!medications.length ? <Empty icon={Pill} title="Vamos organizar sua rotina?" body="Sua conta está pronta. Adicione seu primeiro medicamento." action={<Button title="Adicionar medicamento" icon={Plus} disabled={disabled} onPress={onAdd}/>}/>
      : medications.map(m => <MedicationRow key={m.id} medication={m} status={statusFor(m.id)} onPress={() => onOpen(m)}/>)}
  </Page>;
}

function MedicationForm({ initial, busy, onBack, onSave }: {
  initial: Medication | null; busy: boolean; onBack: () => void; onSave: (draft: MedicationDraft) => Promise<void>;
}) {
  const [draft, setDraft] = useState<MedicationDraft>(initial ?? {
    name: '', dosage: '', quantity: '', time: '', frequency: 'Todos os dias', notes: '',
    reminderEnabled: true, active: true,
  });
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const initialValue = useRef(JSON.stringify(draft));
  const update = (field: keyof MedicationDraft, value: string | boolean) => setDraft(previous => ({ ...previous, [field]: value }));
  const submit = async () => {
    const invalid = validateMedication(draft);
    if (invalid) { setError(invalid); return; }
    setError('');
    try { await onSave(draft); } catch (failure) { setError((failure as Error).message); }
  };
  const back = () => {
    if (busy) return;
    if (JSON.stringify(draft) !== initialValue.current) setDiscard(true);
    else onBack();
  };
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Page title={initial ? 'Editar medicamento' : 'Novo medicamento'} onBack={back}>
      <Field label="Nome do medicamento" value={draft.name} onChangeText={text => update('name', text)} placeholder="Nome do medicamento" editable={!busy} maxLength={120}/>
      <Field label="Dosagem" value={draft.dosage} onChangeText={text => update('dosage', text)} placeholder="Ex.: 50 mg" editable={!busy} maxLength={60}/>
      <Field label="Quantidade por dose" value={draft.quantity} onChangeText={text => update('quantity', text)} placeholder="Ex.: 1 comprimido" editable={!busy} maxLength={60}/>
      <Field label="Horário diário" value={draft.time} onChangeText={text => update('time', text)} placeholder="HH:MM" editable={!busy} maxLength={5} autoCapitalize="none" keyboardType="numbers-and-punctuation"/>
      <InfoRow label="Frequência" value="Todos os dias"/>
      <View style={ui.row}><Icon icon={Bell}/><View style={ui.grow}><Text style={ui.label}>Receber lembrete</Text><Text style={ui.caption}>No horário cadastrado</Text></View>
        <Switch accessibilityLabel="Receber lembrete" value={draft.reminderEnabled} disabled={busy} onValueChange={enabled => update('reminderEnabled', enabled)}
          trackColor={{ false: '#D8DEE3', true: c.primary }} thumbColor="white"/>
      </View>
      <Field label="Observações (opcional)" multiline value={draft.notes} onChangeText={text => update('notes', text)} placeholder="Orientações da sua prescrição" editable={!busy} maxLength={500}/>
      {!!error && <Notice text={error} error/>}
      <Button title="Salvar medicamento" icon={Check} busy={busy} onPress={submit}/>
      <Button title="Cancelar" secondary disabled={busy} onPress={back}/>
    </Page>
    <Dialog value={discard ? {
      title: 'Descartar alterações?', message: 'As alterações deste formulário ainda não foram salvas.',
      danger: true, confirmLabel: 'Descartar', cancelLabel: 'Continuar editando', onConfirm: onBack,
    } : null} close={() => setDiscard(false)}/>
  </KeyboardAvoidingView>;
}

function History({ medications, logs, date }: { medications: Medication[]; logs: DoseLogWithMedication[]; date: string }) {
  const [days, setDays] = useState(1);
  const period = logs.filter(log => log.scheduledDate >= startDate(days) && log.scheduledDate <= date);
  const taken = period.filter(log => log.status === 'taken').length;
  const rows: DoseLogWithMedication[] = [...period];
  if (days === 1) for (const medication of medications.filter(m => m.active)) {
    if (!rows.some(row => row.medicationId === medication.id)) rows.push({
      id: -medication.id, medicationId: medication.id, scheduledDate: date, status: 'pending',
      medicationName: medication.name, dosage: medication.dosage, quantity: medication.quantity, time: medication.time,
    });
  }
  rows.sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate) || a.time.localeCompare(b.time));
  return <Page title="Histórico" subtitle="Cada registro da sua rotina">
    <View accessibilityRole="tablist" style={s.segments}>{[1, 7, 30].map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: value === days }}
      onPress={() => setDays(value)} style={[s.segment, days === value && { backgroundColor: c.surface }]}>
      <Text style={[ui.label, { color: value === days ? c.primary : c.muted }]}>{value === 1 ? 'Hoje' : `${value} dias`}</Text>
    </Pressable>)}</View>
    <Text style={ui.body}>{taken} {taken === 1 ? 'dose tomada' : 'doses tomadas'} · {period.filter(log => log.status === 'missed').length} não tomadas no período</Text>
    {!rows.length ? <Empty icon={HistoryIcon} title="Seu histórico começa com uma dose" body="Os registros confirmados aparecerão aqui."/>
      : rows.map(row => <View key={`${row.medicationId}-${row.scheduledDate}`} style={s.historyRow}>
        <View style={ui.row}><View style={ui.grow}><Text style={ui.subtitle}>{row.medicationName}</Text><Text style={ui.body}>{row.dosage} · {row.quantity}</Text></View><Status status={row.status}/></View>
        <View style={ui.row}><Icon icon={Clock3} size={16} color={c.muted}/><Text style={ui.caption}>{row.time} · {row.scheduledDate.split('-').reverse().join('/')}</Text></View>
        {row.confirmedAt && <Text style={ui.caption}>Registrado às {new Date(row.confirmedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Text>}
      </View>)}
  </Page>;
}
function Profile({ user, name, busy, onSave, onLogout }: {
  user: User; name: string; busy: boolean; onSave: (name: string) => Promise<void>; onLogout: () => void;
}) {
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState('');
  return <Page title="Sua conta" subtitle="Seus dados e preferências">
    <View style={s.profileMark}><Icon icon={UserRound} size={36}/></View>
    <Field label="Nome" value={draft} onChangeText={setDraft} editable={!busy} maxLength={120}/>
    <InfoRow label="E-mail" value={user.email ?? ''}/>
    <Button title="Salvar nome" icon={Check} busy={busy} disabled={draft.trim() === name || !draft.trim()} onPress={async () => {
      setError('');
      try { await onSave(draft); } catch (failure) { setError((failure as Error).message); }
    }}/>
    {!!error && <Notice text={error} error/>}
    <View style={[ui.row, { marginTop: 12 }]}><Icon icon={ShieldCheck} color={c.success}/><Text style={ui.subtitle}>Privacidade</Text></View>
    <Text style={ui.body}>Seus medicamentos e registros ficam vinculados à sua conta. Ao sair, os dados em cache e os lembretes deste aparelho são removidos.</Text>
    <Text style={ui.caption}>MedCare · Versão 1.0.0</Text>
    <Button title="Sair da conta" icon={LogOut} danger disabled={busy} onPress={onLogout}/>
  </Page>;
}
function MedicationRow({ medication, status, onPress }: { medication: Medication; status?: DoseStatus; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${medication.name}, ${medication.time}`} onPress={onPress}
    style={({ pressed }) => [s.listRow, pressed && { backgroundColor: c.background }]}>
    <View style={s.medIcon}><Icon icon={Pill}/></View>
    <View style={ui.grow}><Text style={ui.subtitle}>{medication.name}</Text><Text style={ui.body}>{medication.dosage} · {medication.quantity}</Text><Text style={ui.caption}>{medication.time} · Diário</Text></View>
    {status ? <Status status={status}/> : <Icon icon={medication.reminderEnabled ? Bell : BellOff} size={18} color={c.muted}/>}
  </Pressable>;
}
function Status({ status }: { status: DoseStatus }) {
  const color = status === 'taken' ? c.success : status === 'missed' ? c.danger : c.warning;
  return <View style={[s.status, { backgroundColor: status === 'taken' ? c.successLight : status === 'missed' ? c.dangerLight : '#FFF5DB' }]}>
    <Icon icon={status === 'taken' ? Check : status === 'missed' ? X : Clock3} size={14} color={color}/>
    <Text style={{ color, fontSize: 11, fontWeight: '600', flexShrink: 1 }}>{status === 'taken' ? 'Tomada' : status === 'missed' ? 'Não tomada' : 'Pendente'}</Text>
  </View>;
}
function InfoRow({ label, value }: { label: string; value: string }) {
  return <View style={s.infoRow}><Text style={[ui.body, { flex: 1 }]}>{label}</Text><Text style={[ui.label, { flex: 2, textAlign: 'right' }]}>{value}</Text></View>;
}
const s = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  topbar: { paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderColor: c.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  banner: { paddingHorizontal: 20, paddingTop: 10 },
  successBanner: { flexDirection: 'row', gap: 8, alignItems: 'center', padding: 14, backgroundColor: c.successLight },
  nav: { flexDirection: 'row', borderTopWidth: 1, borderColor: c.border, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 10, backgroundColor: c.surface },
  navItem: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 58 },
  navIcon: { width: 44, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  navText: { fontSize: 11, lineHeight: 16, color: c.muted },
  summary: { paddingVertical: 22, gap: 16, borderBottomWidth: 1, borderColor: c.border },
  summaryCount: { fontSize: 32, lineHeight: 40, fontWeight: '700', color: c.text },
  progress: { height: 6, backgroundColor: c.successLight, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: c.success, borderRadius: 3 },
  stats: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 92 },
  statNumber: { fontSize: 23, fontWeight: '700', color: c.text },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16, borderBottomWidth: 1, borderColor: c.border },
  medIcon: { width: 42, height: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primaryLight },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 6, borderRadius: 6, maxWidth: 106 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: 1, borderColor: c.border },
  detailMark: { width: 76, height: 76, alignSelf: 'center', backgroundColor: c.primaryLight, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  doseHero: { alignItems: 'center', gap: 14, paddingVertical: 18 },
  doseTime: { fontSize: 40, lineHeight: 48, fontWeight: '700', color: c.primary },
  segments: { flexDirection: 'row', padding: 4, borderRadius: 8, backgroundColor: c.background },
  segment: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 6 },
  historyRow: { gap: 10, paddingVertical: 16, borderBottomWidth: 1, borderColor: c.border },
  profileMark: { width: 76, height: 76, backgroundColor: c.primaryLight, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
});
