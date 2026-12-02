import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  SafeAreaProvider,
  SafeAreaView,
  initialWindowMetrics,
} from 'react-native-safe-area-context';
import {
  Bell,
  BellOff,
  CalendarDays,
  Check,
  CircleCheck,
  Clock3,
  History as HistoryIcon,
  House,
  LogOut,
  Pencil,
  Pill,
  Plus,
  RefreshCw,
  ShieldCheck,
  Settings,
  Trash2,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import type { User } from '@supabase/supabase-js';
import { AuthScreen } from './src/AuthScreen';
import { useAuth } from './src/auth';
import { supabase } from './src/supabase';
import { clearCache, readCache, writeCache } from './src/database';
import {
  archiveMedication,
  loadAccount,
  recordDose,
  saveMedication,
  setReminder,
  updateReminder,
  type Snapshot,
} from './src/repository';
import {
  cancelDoseSnoozes,
  cancelMedication,
  clearNotifications,
  notificationsSupported,
  scheduleSnooze,
  scheduleTestNotification,
  syncNotifications,
  watchReminders,
  dismissReminder,
  finishDoseReminder,
} from './src/notifications';
import { ReminderAlarm } from './src/ReminderAlarm';
import { QuantityField } from './src/QuantityField';
import { onReminderDismissed } from './src/reminderLifecycle';
import type { ReminderAction, ReminderEvent } from './src/reminderEvents';
import { NotificationSettings } from './src/NotificationSettings';
import { notificationTestError, NotificationError } from './src/notificationErrors';
import { ReminderControls } from './src/ReminderControls';
import { syncExpiredDoses, onDoseReminderSynced } from './src/doseReminderSync';
import { correctMissedDose } from './src/repository';
import { HistoryCorrection } from './src/HistoryCorrection';
import { SettingsScreen } from './src/SettingsScreen';
import { readReminderPreferences, type ReminderPreferences } from './src/reminderPreferences';
import {
  byTime,
  doseIsDue,
  EarlyDoseError,
  DuplicateMedicationError,
  duplicateMedicationMessage,
  formatTimeInput,
  isDuplicateMedication,
  localDate,
  medicationDescription,
  medicationErrors,
  nextPendingDose,
  searchText,
  startDate,
  validTime,
  type MedicationDraft,
} from './src/domain';
import type { DoseLogWithMedication, DoseStatus, Medication } from './src/types';
import { colors as c } from './src/theme';
import {
  Brand,
  Button,
  Dialog,
  Empty,
  Field,
  Icon,
  IconButton,
  Notice,
  Page,
  Toggle,
  Transition,
  styles as ui,
  type DialogState,
} from './src/ui';

type Screen =
  'home' | 'meds' | 'details' | 'form' | 'dose' | 'history' | 'reminders' | 'profile' | 'settings';
const tabs: { key: Screen; label: string; icon: LucideIcon }[] = [
  { key: 'home', label: 'Início', icon: House },
  { key: 'meds', label: 'Remédios', icon: Pill },
  { key: 'history', label: 'Histórico', icon: HistoryIcon },
  { key: 'reminders', label: 'Lembretes', icon: Bell },
  { key: 'profile', label: 'Perfil', icon: UserRound },
];
const emptySnapshot: Snapshot = { medications: [], logs: [] };

export default function App({ alarmOnly = false }: { alarmOnly?: boolean }) {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AppContent alarmOnly={alarmOnly} />
    </SafeAreaProvider>
  );
}

function AppContent({ alarmOnly }: { alarmOnly: boolean }) {
  const auth = useAuth();
  return (
    <SafeAreaView style={ui.app}>
      <StatusBar style="dark" />
      <View style={ui.frame}>
        {!!auth.error && (
          <View style={[s.banner, ui.row]}>
            <View style={ui.grow}>
              <Notice text={auth.error} error />
            </View>
            <IconButton icon={X} label="Fechar aviso" onPress={auth.dismissError} />
          </View>
        )}
        {auth.loading ? (
          <View style={s.loading}>
            <ActivityIndicator color={c.primary} />
            <Text style={ui.body}>Abrindo sua conta...</Text>
          </View>
        ) : !auth.session || auth.recovery ? (
          alarmOnly ? (
            <Button
              title="Desbloqueie o celular e abra o MedCare para entrar"
              onPress={() => BackHandler.exitApp()}
            />
          ) : (
            <AuthScreen recovery={auth.recovery} finishRecovery={auth.finishRecovery} />
          )
        ) : (
          <AccountApp key={auth.session.user.id} user={auth.session.user} alarmOnly={alarmOnly} />
        )}
      </View>
    </SafeAreaView>
  );
}

function AccountApp({ user, alarmOnly }: { user: User; alarmOnly: boolean }) {
  const [screen, setScreen] = useState<Screen>('home');
  const [snapshot, setSnapshot] = useState<Snapshot>(() =>
    alarmOnly ? (readCache(user.id) ?? emptySnapshot) : emptySnapshot,
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(!alarmOnly);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState('');
  const [success, setSuccess] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [alarms, setAlarms] = useState<ReminderEvent[]>([]);
  const [date, setDate] = useState(localDate());
  const [clock, setClock] = useState(() => new Date());
  const [profileName, setProfileName] = useState(String(user.user_metadata.full_name ?? ''));
  // O bloqueio síncrono evita dois envios antes que o estado busy seja atualizado.
  const actionLock = useRef(false);
  const alive = useRef(true);
  const logoutInProgress = useRef(false);
  // Mantém a ordem entre reagendamentos e a remoção dos avisos ao sair da conta.
  const notificationQueue = useRef(Promise.resolve());
  const [preferences, setPreferences] = useState(() =>
    readReminderPreferences(user.user_metadata.reminder_preferences),
  );
  const [notificationRevision, setNotificationRevision] = useState(0);
  useEffect(() => {
    const next = readReminderPreferences(user.user_metadata.reminder_preferences);
    setPreferences((current) =>
      JSON.stringify(current) === JSON.stringify(next) ? current : next,
    );
  }, [user.user_metadata.reminder_preferences]);
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const selected = snapshot.medications.find((m) => m.id === selectedId) ?? null;
  const alarm = alarms[0];
  useEffect(
    () =>
      onReminderDismissed((identifier) => {
        setAlarms((current) => current.filter((event) => event.identifier !== identifier));
      }),
    [],
  );
  const alarmMedication = snapshot.medications.find((m) => m.id === alarm?.medicationId) ?? null;
  const alarmRecorded = snapshot.logs.some(
    (log) =>
      log.medicationId === alarm?.medicationId &&
      log.scheduledDate === alarm?.scheduledDate &&
      log.status !== 'pending',
  );
  useEffect(
    () =>
      watchReminders(user.id, (event) => {
        setAlarms((current) => {
          const index = current.findIndex(
            (item) =>
              item.medicationId === event.medicationId &&
              item.scheduledDate === event.scheduledDate &&
              item.test === event.test,
          );
          if (index < 0) return [...current, event];
          return current.map((item, i) => (i === index && event.action !== 'open' ? event : item));
        });
      }),
    [user.id],
  );
  const active = snapshot.medications.filter((m) => m.active);
  const enabledReminders = active.filter((m) => m.reminderEnabled).length;
  const statusFor = (id: number): DoseStatus =>
    snapshot.logs.find((log) => log.medicationId === id && log.scheduledDate === date)?.status ??
    'pending';

  const applySnapshot = useCallback(
    (next: Snapshot) => {
      if (!alive.current || logoutInProgress.current) return;
      setSnapshot(next);
      try {
        writeCache(user.id, next);
      } catch {
        /* Uma falha no cache não invalida os dados recebidos do servidor. */
      }
      if (alarmOnly) return;
      notificationQueue.current = notificationQueue.current.then(async () => {
        if (!alive.current || logoutInProgress.current) return;
        try {
          const permitted = await syncNotifications(
            user.id,
            next.medications,
            preferencesRef.current,
            next.logs,
          );
          if (alive.current) setNotificationRevision((value) => value + 1);
          if (!permitted && notificationsSupported && alive.current)
            setNotice(
              'Permita notificações nas configurações do celular para receber os lembretes.',
            );
        } catch (failure) {
          if (alive.current) setNotice(notificationTestError(failure).message);
        }
      });
    },
    [user.id, alarmOnly],
  );

  useEffect(() => {
    if (!loading && !offline) applySnapshot(snapshotRef.current);
  }, [preferences, date, loading, offline, applySnapshot]);

  const refresh = useCallback(async () => {
    await syncExpiredDoses(user.id);
    const [next, account] = await Promise.all([
      loadAccount(user.id),
      supabase!.auth.getUser().catch(() => null),
    ]);
    if (!alive.current || logoutInProgress.current) return;
    if (account?.data.user) {
      const updated = readReminderPreferences(account.data.user.user_metadata.reminder_preferences);
      preferencesRef.current = updated;
      setPreferences((current) =>
        JSON.stringify(current) === JSON.stringify(updated) ? current : updated,
      );
    }
    setOffline(false);
    setNotice('');
    applySnapshot(next);
  }, [user.id, applySnapshot]);

  useEffect(() => {
    alive.current = true;
    const unsubscribeDoseSync = onDoseReminderSynced((accountId) => {
      if (accountId === user.id && alive.current && !logoutInProgress.current)
        void refresh().catch(() => {
          if (alive.current) setOffline(true);
        });
    });
    void refresh()
      .catch(() => {
        if (!alive.current) return;
        const cached = readCache(user.id);
        setSnapshot(cached ?? emptySnapshot);
        setOffline(true);
        setNotice(
          cached
            ? 'Sem conexão com sua conta. Exibindo os últimos dados salvos neste aparelho.'
            : 'Não foi possível carregar sua conta. Verifique sua conexão e tente novamente.',
        );
      })
      .finally(() => {
        if (alive.current) setLoading(false);
      });
    const timer = setInterval(() => {
      setDate(localDate());
      setClock(new Date());
    }, 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setDate(localDate());
        void refresh().catch(() => {
          if (alive.current) setOffline(true);
        });
      }
    });
    const expiryTimer = setInterval(() => {
      void syncExpiredDoses(user.id)
        .then((changed) => {
          if (changed && alive.current) return refresh();
        })
        .catch(() => {});
    }, 15000);
    return () => {
      alive.current = false;
      clearInterval(timer);
      clearInterval(expiryTimer);
      unsubscribeDoseSync();
      subscription.remove();
      // Fechar a interface não cancela alarmes. A saída da conta faz a limpeza explicitamente.
    };
  }, [refresh, user.id]);

  const navigate = (next: Screen) => {
    if (!actionLock.current) {
      setSuccess('');
      setScreen(next);
    }
  };
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (actionLock.current) return true;
      if (screen === 'form' || screen === 'home') return false;
      setSuccess('');
      setScreen(screen === 'details' ? 'meds' : screen === 'settings' ? 'profile' : 'home');
      return true;
    });
    return () => listener.remove();
  }, [screen]);
  const run = async (operation: () => Promise<void>, onFailure?: (error: unknown) => Error) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setNotice('');
    try {
      await operation();
    } catch (error) {
      if (onFailure) throw onFailure(error);
      if (
        error instanceof DuplicateMedicationError ||
        error instanceof NotificationError ||
        error instanceof EarlyDoseError
      )
        throw error;
      const message =
        error instanceof Error &&
        (error.message.startsWith('Permita') ||
          error.message.startsWith('O limite de lembretes') ||
          error.message.startsWith('Este medicamento'))
          ? error.message
          : 'Não foi possível concluir. Verifique sua conexão e tente novamente.';
      throw new Error(message);
    } finally {
      actionLock.current = false;
      if (alive.current) setBusy(false);
    }
  };
  const report = (operation: () => Promise<void>) => {
    void run(operation).catch((error) =>
      setDialog({ title: 'Não foi possível concluir', message: error.message, danger: true }),
    );
  };
  const savePreferences = (value: ReminderPreferences) => {
    setSuccess('');
    report(async () => {
      const { error } = await supabase!.auth.updateUser({ data: { reminder_preferences: value } });
      if (error) throw error;
      preferencesRef.current = value;
      setPreferences(value);
      setSuccess('Preferências salvas.');
    });
  };
  const testNotification = () =>
    run(async () => {
      const task = notificationQueue.current.then(() =>
        scheduleTestNotification(user.id, preferencesRef.current),
      );
      notificationQueue.current = task.catch(() => {});
      await task;
      setDialog({
        title: 'Teste agendado',
        message:
          'O aviso deve aparecer em cerca de 10 segundos, conforme as permissões do celular.',
        success: true,
      });
    }, notificationTestError);
  const refreshAfterWrite = async (message: string) => {
    try {
      await refresh();
    } catch {
      setOffline(true);
      setNotice(
        'A alteração foi salva, mas não conseguimos atualizar a lista. Toque em Atualizar.',
      );
    }
    setSuccess(message);
  };
  const askLogout = () =>
    setDialog({
      title: 'Sair da sua conta?',
      message:
        'Os lembretes deste aparelho serão desativados. Seus registros continuam salvos na sua conta.',
      confirmLabel: 'Sair',
      cancelLabel: 'Continuar aqui',
      onConfirm: () =>
        run(async () => {
          logoutInProgress.current = true;
          await notificationQueue.current;
          try {
            await clearNotifications();
            const { error } = await supabase!.auth.signOut({ scope: 'local' });
            if (error) throw error;
            clearCache(user.id);
          } catch (error) {
            logoutInProgress.current = false;
            throw error;
          }
        }),
    });
  const askArchive = (medication: Medication) => {
    setDialog({
      title: 'Excluir medicamento?',
      message: `${medication.name} sairá da sua rotina. Os registros anteriores continuarão no histórico.`,
      danger: true,
      confirmLabel: 'Excluir',
      cancelLabel: 'Cancelar',
      onConfirm: () =>
        run(async () => {
          await archiveMedication(user.id, medication.id);
          await cancelMedication(medication.id).catch(() => {});
          await refreshAfterWrite('Medicamento removido da rotina.');
          setScreen('meds');
          setSelectedId(null);
          setDialog({
            title: 'Medicamento removido',
            message: `${medication.name} foi removido da sua rotina. Os registros anteriores continuam no histórico.`,
            success: true,
            confirmLabel: 'Entendi',
          });
        }),
    });
  };
  const askDose = (status: 'taken' | 'missed') => {
    if (!selected) return;
    if (!doseIsDue(date, selected.time)) {
      setDialog({
        title: 'Ainda não está no horário',
        message: new EarlyDoseError(selected.time).message,
        danger: true,
      });
      return;
    }
    const medication = selected;
    const scheduledDate = date;
    setDialog({
      title: status === 'taken' ? 'Você tomou esta dose?' : 'Registrar dose não tomada?',
      message: `${medication.name} · ${medicationDescription(medication)}\nHorário: ${medication.time}.\n${status === 'taken' ? 'Confirme se você tomou esta dose.' : 'Confirme se você não tomou esta dose.'}`,
      confirmLabel: 'Confirmar registro',
      cancelLabel: 'Voltar',
      onConfirm: () =>
        run(async () => {
          const inserted = await recordDose(user.id, medication, scheduledDate, status);
          await finishDoseReminder(user.id, medication.id, scheduledDate).catch(() => {});
          await refreshAfterWrite(
            inserted
              ? 'Dose registrada com sucesso.'
              : 'Esta dose já estava registrada. O histórico foi atualizado.',
          );
          setScreen('history');
        }),
    });
  };

  const closeAlarm = () => {
    if (!alarm || actionLock.current) return;
    void dismissReminder(alarm.identifier).catch(() => {});
    setAlarms((current) => current.filter((item) => item !== alarm));
    if (alarmOnly) BackHandler.exitApp();
  };
  const actOnAlarm = async (action: ReminderAction) => {
    if (!alarm) return;
    if (actionLock.current) throw new Error('Aguarde a operação atual e tente novamente.');
    await run(async () => {
      if (alarm.test) {
        if (action === 'snooze') {
          await notificationQueue.current;
          await scheduleTestNotification(
            user.id,
            preferencesRef.current,
            preferencesRef.current.interval * 60,
          ).catch((error) => {
            throw notificationTestError(error);
          });
          setSuccess(
            `Teste adiado por ${preferencesRef.current.interval} minutos. Nenhuma dose foi registrada.`,
          );
        } else setSuccess('Teste concluído. Nenhuma dose foi registrada.');
      } else {
        // Adiar é local; registrar exige conferir doses já respondidas em outro aparelho.
        const latest = action === 'snooze' ? snapshotRef.current : await loadAccount(user.id);
        const medication = latest.medications.find((m) => m.id === alarm.medicationId && m.active);
        if (!medication) throw new Error('Este medicamento não está mais na sua rotina.');
        const recorded = latest.logs.some(
          (log) =>
            log.medicationId === medication.id &&
            log.scheduledDate === alarm.scheduledDate &&
            log.status !== 'pending',
        );
        await notificationQueue.current;
        if (recorded) {
          await finishDoseReminder(user.id, medication.id, alarm.scheduledDate).catch(() => {});
          applySnapshot(latest);
          setSuccess('Esta dose já estava registrada.');
        } else if (action === 'snooze') {
          if (!medication.reminderEnabled || !preferencesRef.current.enabled)
            throw new Error('Permita os lembretes deste medicamento antes de adiar.');
          await scheduleSnooze(
            user.id,
            medication,
            preferencesRef.current,
            alarm.scheduledDate,
          ).catch((error) => {
            throw notificationTestError(error);
          });
          setSuccess(`Lembrete adiado por ${preferencesRef.current.interval} minutos.`);
        } else {
          await recordDose(user.id, medication, alarm.scheduledDate, action);
          await finishDoseReminder(user.id, medication.id, alarm.scheduledDate).catch(() => {});
          await refreshAfterWrite('Dose registrada com sucesso.');
          setScreen('history');
        }
      }
      await dismissReminder(alarm.identifier).catch(() => {});
      setAlarms((current) => current.filter((item) => item !== alarm));
    });
    if (alarmOnly) BackHandler.exitApp();
  };

  const formSave = async (draft: MedicationDraft) => {
    if (isDuplicateMedication(draft, active)) throw new DuplicateMedicationError();
    await run(async () => {
      await saveMedication(user.id, draft);
      await refreshAfterWrite('Medicamento salvo.');
      setScreen('meds');
      setSelectedId(null);
      setDialog({
        title: draft.id ? 'Alterações salvas' : 'Medicamento cadastrado',
        message: draft.id
          ? 'As informações do medicamento foram atualizadas.'
          : 'Você já pode acompanhar as doses na tela Início.',
        success: true,
        confirmLabel: 'Continuar',
      });
    });
  };
  const toggle = (medication: Medication, enabled: boolean) =>
    report(async () => {
      await setReminder(user.id, medication.id, enabled);
      await refreshAfterWrite(enabled ? 'Lembrete ativado.' : 'Lembrete desativado.');
    });
  const currentTab =
    screen === 'details' || screen === 'form'
      ? 'meds'
      : screen === 'dose'
        ? 'home'
        : screen === 'settings'
          ? 'profile'
          : screen;
  if (alarmOnly)
    return alarm ? (
      <ReminderAlarm
        embedded
        event={alarm}
        medication={alarmMedication}
        recorded={alarmRecorded}
        interval={preferences.interval}
        limit={preferences.limit}
        canSnooze={alarm.test || (!!alarmMedication?.reminderEnabled && preferences.enabled)}
        onAction={actOnAlarm}
        onClose={closeAlarm}
      />
    ) : (
      <View style={s.loading}>
        <Text style={ui.body}>MedCare · Alarmes</Text>
        <Button title="Fechar" onPress={() => BackHandler.exitApp()} />
      </View>
    );
  return (
    <View style={{ flex: 1 }}>
      <View style={s.topbar}>
        <View style={ui.grow}>
          <Brand />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sair"
          disabled={busy}
          onPress={askLogout}
          style={({ pressed }) => [s.logout, (pressed || busy) && { opacity: 0.55 }]}
        >
          <Icon icon={LogOut} size={18} color={c.danger} />
          <Text style={[ui.label, { color: c.danger }]}>Sair</Text>
        </Pressable>
      </View>
      {!!notice && (
        <View style={s.banner}>
          <Notice text={notice} />
        </View>
      )}
      {!!success && (
        <View accessibilityLiveRegion="polite" style={s.successBanner}>
          <Icon icon={CircleCheck} size={18} color={c.success} />
          <Text style={[ui.body, { color: c.success, flex: 1 }]}>{success}</Text>
        </View>
      )}
      {offline && (
        <View style={s.banner}>
          <Button
            title="Atualizar dados"
            icon={RefreshCw}
            secondary
            busy={busy}
            onPress={() => report(refresh)}
          />
        </View>
      )}
      {loading ? (
        <View style={s.loading}>
          <ActivityIndicator color={c.primary} />
          <Text style={ui.body}>Carregando sua rotina...</Text>
        </View>
      ) : (
        <Transition route={screen}>
          {screen === 'home' && (
            <Home
              medications={active}
              name={profileName.split(' ')[0] ?? ''}
              date={date}
              statusFor={statusFor}
              onOpen={(m) => {
                setSelectedId(m.id);
                navigate('dose');
              }}
              onAdd={() => {
                setSelectedId(null);
                navigate('form');
              }}
              disabled={busy || offline}
            />
          )}
          {screen === 'meds' && (
            <Medications
              medications={active}
              disabled={busy || offline}
              onAdd={() => {
                setSelectedId(null);
                navigate('form');
              }}
              onOpen={(m) => {
                setSelectedId(m.id);
                navigate('details');
              }}
              onEdit={(m) => {
                setSelectedId(m.id);
                navigate('form');
              }}
              onDelete={askArchive}
            />
          )}
          {screen === 'details' && selected && (
            <Page
              title={selected.name}
              subtitle={medicationDescription(selected)}
              onBack={() => navigate('meds')}
            >
              <View style={s.detailMark}>
                <Icon icon={Pill} size={38} />
              </View>
              <InfoRow label="Horário" value={selected.time} />
              <InfoRow label="Frequência" value={selected.frequency} />
              <InfoRow
                label="Lembrete"
                value={selected.reminderEnabled ? 'Ativado' : 'Desativado'}
              />
              {!!selected.notes && (
                <View style={{ gap: 8 }}>
                  <Text style={ui.label}>Observações</Text>
                  <Text style={ui.body}>{selected.notes}</Text>
                </View>
              )}
              <Button
                title="Editar medicamento"
                icon={Pencil}
                disabled={busy || offline}
                onPress={() => navigate('form')}
              />
              <Button
                title="Excluir medicamento"
                icon={Trash2}
                disabled={busy || offline}
                danger
                onPress={() => askArchive(selected)}
              />
            </Page>
          )}
          {screen === 'form' && (
            <MedicationForm
              key={selectedId ?? 'new'}
              initial={selected}
              onBack={() => navigate(selected ? 'details' : 'meds')}
              onSave={formSave}
              busy={busy}
            />
          )}
          {screen === 'dose' && selected && (
            <Page title="Registro da dose" onBack={() => navigate('home')}>
              <View style={s.doseHero}>
                <View style={s.detailMark}>
                  <Icon icon={Clock3} size={36} />
                </View>
                <Text style={s.doseTime}>{selected.time}</Text>
                <Text style={ui.title}>{selected.name}</Text>
                <Text style={ui.body}>{medicationDescription(selected)}</Text>
                <Status status={statusFor(selected.id)} />
              </View>
              {!!selected.notes && <Notice text={selected.notes} />}
              {statusFor(selected.id) !== 'pending' ? (
                <Notice text="Esta dose já foi registrada hoje. Consulte o histórico para ver a confirmação." />
              ) : (
                <>
                  <Button
                    title="Tomei esta dose"
                    icon={Check}
                    tone="success"
                    disabled={busy || offline || !doseIsDue(date, selected.time, clock)}
                    onPress={() => askDose('taken')}
                  />
                  <Button
                    title="Não tomei esta dose"
                    icon={X}
                    danger
                    disabled={busy || offline || !doseIsDue(date, selected.time, clock)}
                    onPress={() => askDose('missed')}
                  />
                  {!doseIsDue(date, selected.time, clock) && (
                    <Notice
                      text={`Você poderá registrar esta dose a partir das ${selected.time}.`}
                    />
                  )}
                  {notificationsSupported && (
                    <Button
                      title={`Lembrar em ${preferences.interval} minutos`}
                      icon={Clock3}
                      tone="warning"
                      disabled={busy || offline || !preferences.enabled}
                      onPress={() =>
                        report(async () => {
                          await notificationQueue.current;
                          await scheduleSnooze(user.id, selected, preferencesRef.current).catch(
                            (error) => {
                              throw notificationTestError(error);
                            },
                          );
                          setDialog({
                            title: 'Lembrete adiado',
                            message: `Um aviso foi agendado para daqui a ${preferences.interval} minutos. A entrega depende das permissões e das restrições do celular.`,
                            success: true,
                          });
                        })
                      }
                    />
                  )}
                </>
              )}
            </Page>
          )}
          {screen === 'history' && (
            <History
              medications={snapshot.medications}
              logs={snapshot.logs}
              date={date}
              onCorrect={async (id, takenAt) => {
                await correctMissedDose(id, takenAt);
                await refresh();
              }}
            />
          )}
          {screen === 'reminders' && (
            <Page title="Lembretes" subtitle="Escolha quais lembretes quer receber">
              <ReminderControls
                value={preferences}
                disabled={busy || offline}
                onChange={savePreferences}
              />
              <Button
                title="Som, vibração e permissões"
                icon={Settings}
                secondary
                onPress={() => navigate('settings')}
              />
              {active.length > 0 && (
                <Text style={ui.label}>
                  {enabledReminders === 0
                    ? 'Nenhum lembrete ativado'
                    : `${enabledReminders} ${enabledReminders === 1 ? 'lembrete ativado' : 'lembretes ativados'}`}
                </Text>
              )}
              {active.length > 0 && !notificationsSupported && (
                <Notice text="Os lembretes chegam pelo app no celular, com sua conta conectada e as notificações permitidas. Eles não são enviados pelo navegador." />
              )}
              {active.length > 0 && notificationsSupported && (
                <NotificationSettings
                  busy={busy}
                  onTest={testNotification}
                  repeat={preferences.enabled && preferences.repeat}
                  revision={notificationRevision}
                />
              )}
              {active.length > 0 && (
                <Text accessibilityRole="header" style={ui.subtitle}>
                  Por medicamento
                </Text>
              )}
              {active.length === 0 ? (
                <Empty
                  icon={Bell}
                  title="Seus lembretes começam aqui"
                  body="Adicione um medicamento e escolha o horário do lembrete."
                  action={
                    <Button
                      title="Adicionar medicamento"
                      icon={Plus}
                      disabled={busy || offline}
                      onPress={() => {
                        setSelectedId(null);
                        navigate('form');
                      }}
                    />
                  }
                />
              ) : (
                [...active].sort(byTime).map((m) => (
                  <ReminderRow
                    key={m.id}
                    medication={m}
                    disabled={busy || offline}
                    busy={busy}
                    onToggle={(enabled) => toggle(m, enabled)}
                    onSave={(time, enabled) =>
                      run(async () => {
                        if (isDuplicateMedication({ ...m, time }, active))
                          throw new DuplicateMedicationError();
                        await updateReminder(user.id, m.id, time, enabled);
                        if (time !== m.time) await cancelDoseSnoozes(m.id).catch(() => {});
                        await refreshAfterWrite('Lembrete atualizado.');
                      })
                    }
                  />
                ))
              )}
            </Page>
          )}
          {screen === 'profile' && (
            <Profile
              user={user}
              name={profileName}
              busy={busy}
              onSave={async (name) => {
                await run(async () => {
                  const { error } = await supabase!.auth.updateUser({
                    data: { full_name: name.trim() },
                  });
                  if (error) throw error;
                  setProfileName(name.trim());
                  setSuccess('Nome atualizado.');
                });
              }}
              onLogout={askLogout}
              onSettings={() => navigate('settings')}
            />
          )}
          {screen === 'settings' && (
            <SettingsScreen
              preferences={preferences}
              busy={busy}
              disabled={busy || offline}
              notificationRevision={notificationRevision}
              onChange={savePreferences}
              onTest={testNotification}
              onBack={() => navigate('profile')}
              onReminders={() => navigate('reminders')}
            />
          )}
        </Transition>
      )}
      {screen !== 'form' && (
        <View style={s.nav}>
          <View
            accessibilityRole="tablist"
            accessibilityLabel="Navegação principal"
            style={s.navItems}
          >
            {tabs.map((tab) => (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected: currentTab === tab.key, disabled: busy }}
                disabled={busy}
                onPress={() => navigate(tab.key)}
                style={({ pressed }) => [s.navItem, pressed && { opacity: 0.6 }]}
              >
                <View
                  style={[s.navIcon, currentTab === tab.key && { backgroundColor: c.primaryLight }]}
                >
                  <Icon
                    icon={tab.icon}
                    size={22}
                    color={currentTab === tab.key ? c.primary : c.muted}
                  />
                </View>
                <Text
                  style={[
                    s.navText,
                    currentTab === tab.key && { color: c.primary, fontWeight: '700' },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {/* A confirmação de remoção pode abrir outro aviso; feche apenas o diálogo original. */}
      {alarm && !loading && !dialog && (
        <ReminderAlarm
          key={`${alarm.identifier}:${alarm.action}`}
          event={alarm}
          medication={alarmMedication}
          recorded={alarmRecorded}
          interval={preferences.interval}
          limit={preferences.limit}
          canSnooze={alarm.test || (!!alarmMedication?.reminderEnabled && preferences.enabled)}
          onAction={actOnAlarm}
          onClose={closeAlarm}
        />
      )}
      <Dialog
        value={dialog}
        close={() => setDialog((current) => (current === dialog ? null : current))}
      />
    </View>
  );
}

function Home({
  medications,
  name,
  date,
  statusFor,
  onOpen,
  onAdd,
  disabled,
}: {
  medications: Medication[];
  name: string;
  date: string;
  statusFor: (id: number) => DoseStatus;
  onOpen: (medication: Medication) => void;
  onAdd: () => void;
  disabled: boolean;
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const taken = medications.filter((m) => statusFor(m.id) === 'taken').length;
  const missed = medications.filter((m) => statusFor(m.id) === 'missed').length;
  const pending = medications.length - taken - missed;
  const formattedDate = new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const dateLabel = formattedDate.charAt(0).toLocaleUpperCase('pt-BR') + formattedDate.slice(1);
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const next = nextPendingDose(medications, statusFor, time);
  const earlier = medications.filter((m) => statusFor(m.id) === 'pending' && m.time < time).length;
  return (
    <Page title={name ? `Olá, ${name}` : 'Sua rotina'} subtitle={dateLabel}>
      {!medications.length ? (
        <Empty
          icon={Pill}
          title="Vamos organizar sua rotina?"
          body="Adicione seu primeiro medicamento para acompanhar as doses do dia."
          action={
            <Button
              title="Adicionar meu primeiro medicamento"
              icon={Plus}
              disabled={disabled}
              onPress={onAdd}
            />
          }
        />
      ) : (
        <>
          <View style={s.summary}>
            <View style={ui.row}>
              <Icon icon={CalendarDays} color={c.success} />
              <Text style={[ui.subtitle, { color: c.success }]}>Sua rotina de hoje</Text>
            </View>
            <Text style={s.summaryCount}>
              {taken}
              <Text style={[ui.subtitle, { color: c.muted }]}>
                {' '}
                de {medications.length} {medications.length === 1 ? 'dose tomada' : 'doses tomadas'}
              </Text>
            </Text>
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: medications.length || 1, now: taken }}
              style={s.progress}
            >
              <View
                style={[
                  s.progressFill,
                  { width: `${medications.length ? (taken / medications.length) * 100 : 0}%` },
                ]}
              />
            </View>
          </View>
          <View style={s.stats}>
            {[
              { label: 'Tomadas', value: taken, icon: CircleCheck, color: c.success },
              { label: 'Pendentes', value: pending, icon: Clock3, color: c.warning },
              { label: 'Não tomadas', value: missed, icon: X, color: c.danger },
            ].map((stat) => (
              <View key={stat.label} style={s.stat}>
                <Icon icon={stat.icon} color={stat.color} />
                <Text style={s.statNumber}>{stat.value}</Text>
                <Text style={[ui.caption, { textAlign: 'center' }]}>{stat.label}</Text>
              </View>
            ))}
          </View>
          {next ? (
            <View
              style={[s.card, { backgroundColor: c.primaryLight, borderColor: c.primaryLight }]}
            >
              <View style={ui.row}>
                <Icon icon={Clock3} />
                <Text style={ui.label}>
                  {next.time >= time ? 'Próxima dose pendente' : 'Registro pendente de hoje'}
                </Text>
              </View>
              <Text style={[ui.title, { color: c.primary }]}>{next.time}</Text>
              <Text style={ui.subtitle}>{next.name}</Text>
              <Text style={ui.body}>{medicationDescription(next)}</Text>
              {earlier > 0 && (
                <Text style={ui.body}>
                  {earlier === 1
                    ? 'Há uma dose de um horário anterior sem registro.'
                    : `Há ${earlier} doses de horários anteriores sem registro.`}
                </Text>
              )}
              <Button title="Ver dose" onPress={() => onOpen(next)} />
            </View>
          ) : (
            <Notice text="Todas as doses de hoje têm um registro. Você pode consultá-las no histórico." />
          )}
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={ui.subtitle}>Medicamentos de hoje</Text>
            <IconButton
              icon={Plus}
              label="Adicionar medicamento"
              disabled={disabled}
              onPress={onAdd}
            />
          </View>
          {[...medications].sort(byTime).map((m) => (
            <MedicationRow
              key={m.id}
              medication={m}
              status={statusFor(m.id)}
              onPress={() => onOpen(m)}
            />
          ))}
        </>
      )}
    </Page>
  );
}

function Medications({
  medications,
  disabled,
  onAdd,
  onOpen,
  onEdit,
  onDelete,
}: {
  medications: Medication[];
  disabled: boolean;
  onAdd: () => void;
  onOpen: (medication: Medication) => void;
  onEdit: (medication: Medication) => void;
  onDelete: (medication: Medication) => void;
}) {
  const [query, setQuery] = useState('');
  const filtered = medications
    .filter((m) => searchText(m.name).includes(searchText(query)))
    .sort(byTime);
  return (
    <Page
      title="Seus medicamentos"
      subtitle={`${medications.length} ${medications.length === 1 ? 'medicamento na rotina' : 'medicamentos na rotina'}`}
    >
      <Button title="Adicionar medicamento" icon={Plus} disabled={disabled} onPress={onAdd} />
      {medications.length > 0 && (
        <Field
          label="Buscar medicamento"
          placeholder="Digite o nome"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          returnKeyType="search"
        />
      )}
      {!medications.length ? (
        <Empty
          icon={Pill}
          title="Sua lista começa aqui"
          body="Adicione seu primeiro medicamento para organizar os horários."
        />
      ) : !filtered.length ? (
        <Empty
          icon={Pill}
          title="Nenhum medicamento encontrado"
          body="Tente outro nome ou limpe a busca para ver todos."
          action={<Button title="Limpar busca" secondary onPress={() => setQuery('')} />}
        />
      ) : (
        filtered.map((m) => (
          <View key={m.id} style={s.medicationCard}>
            <MedicationRow medication={m} onPress={() => onOpen(m)} />
            <View style={ui.row}>
              <View style={ui.grow}>
                <Button
                  title="Editar"
                  accessibilityLabel={`Editar ${m.name}`}
                  icon={Pencil}
                  secondary
                  disabled={disabled}
                  onPress={() => onEdit(m)}
                />
              </View>
              <View style={ui.grow}>
                <Button
                  title="Excluir"
                  accessibilityLabel={`Excluir ${m.name}`}
                  icon={Trash2}
                  danger
                  disabled={disabled}
                  onPress={() => onDelete(m)}
                />
              </View>
            </View>
          </View>
        ))
      )}
    </Page>
  );
}

function ReminderRow({
  medication,
  disabled,
  busy,
  onToggle,
  onSave,
}: {
  medication: Medication;
  disabled: boolean;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onSave: (time: string, enabled: boolean) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState(medication.time);
  const [enabled, setEnabled] = useState(medication.reminderEnabled);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const timeError = !time
    ? 'Informe o horário do lembrete.'
    : !validTime(time)
      ? 'Informe um horário válido, entre 00:00 e 23:59.'
      : '';
  const changed = time !== medication.time || enabled !== medication.reminderEnabled;
  const displayedEnabled = editing ? enabled : medication.reminderEnabled;
  const cancel = () => {
    if (changed)
      setDialog({
        title: 'Descartar alterações?',
        message: 'O novo horário e as alterações deste lembrete ainda não foram salvos.',
        danger: true,
        confirmLabel: 'Descartar',
        cancelLabel: 'Continuar editando',
        onConfirm: () => setEditing(false),
      });
    else setEditing(false);
  };
  return (
    <View style={s.card}>
      <View style={ui.row}>
        <View style={s.medIcon}>
          <Icon icon={displayedEnabled ? Bell : BellOff} />
        </View>
        <View style={ui.grow}>
          <Text style={ui.subtitle}>{medication.name}</Text>
          <Text style={ui.body}>{medication.time} · Todos os dias</Text>
          <Text style={[ui.caption, { color: displayedEnabled ? c.success : c.muted }]}>
            {displayedEnabled ? 'Ativado' : 'Desativado'}
          </Text>
        </View>
        <Toggle
          label={`Lembrete de ${medication.name}`}
          disabled={disabled}
          value={displayedEnabled}
          onValueChange={editing ? setEnabled : onToggle}
        />
      </View>
      {editing ? (
        <>
          <Field
            label="Horário do lembrete"
            hint="Este também será o horário da dose na sua rotina."
            error={submitted ? timeError : undefined}
            value={time}
            onChangeText={(value) => {
              setTime(formatTimeInput(value));
              setError('');
            }}
            editable={!disabled}
            placeholder="HH:MM"
            inputMode="numeric"
            keyboardType="number-pad"
          />
          {!!error && <Notice text={error} error />}
          <Button
            title="Salvar lembrete"
            icon={Check}
            busy={busy}
            disabled={disabled}
            onPress={async () => {
              setSubmitted(true);
              setError('');
              if (timeError) {
                setDialog({
                  title: 'Revise o horário',
                  message: timeError,
                  danger: true,
                  confirmLabel: 'Corrigir horário',
                });
                return;
              }
              try {
                await onSave(time, enabled);
                setEditing(false);
              } catch (failure) {
                setError((failure as Error).message);
                if (failure instanceof DuplicateMedicationError)
                  setDialog({
                    title: 'Lembrete já cadastrado',
                    message: duplicateMedicationMessage,
                    danger: true,
                    confirmLabel: 'Corrigir horário',
                  });
              }
            }}
          />
          <Button title="Cancelar edição" secondary disabled={busy} onPress={cancel} />
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Editar lembrete de ${medication.name}`}
          disabled={disabled}
          onPress={() => {
            setTime(medication.time);
            setEnabled(medication.reminderEnabled);
            setSubmitted(false);
            setError('');
            setEditing(true);
          }}
          style={({ pressed }) => [
            ui.row,
            { minHeight: 44, alignSelf: 'flex-start', opacity: disabled ? 0.5 : pressed ? 0.7 : 1 },
          ]}
        >
          <Icon icon={Pencil} size={18} />
          <Text style={[ui.label, { color: c.primary }]}>Editar lembrete</Text>
        </Pressable>
      )}
      <Dialog value={dialog} close={() => setDialog(null)} />
    </View>
  );
}

function MedicationForm({
  initial,
  busy,
  onBack,
  onSave,
}: {
  initial: Medication | null;
  busy: boolean;
  onBack: () => void;
  onSave: (draft: MedicationDraft) => Promise<void>;
}) {
  const [draft, setDraft] = useState<MedicationDraft>(
    initial ?? {
      name: '',
      dosage: '',
      quantity: '',
      time: '',
      frequency: 'Todos os dias',
      notes: '',
      reminderEnabled: true,
      active: true,
    },
  );
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const initialValue = useRef(JSON.stringify(draft));
  const [submitted, setSubmitted] = useState(false);
  const [validationDialog, setValidationDialog] = useState<DialogState | null>(null);
  const fieldErrors = submitted ? medicationErrors(draft) : {};
  const update = (field: keyof MedicationDraft, value: string | boolean) => {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setError('');
  };
  const submit = async () => {
    setSubmitted(true);
    setError('');
    const errors = Object.values(medicationErrors(draft));
    if (errors.length) {
      setValidationDialog({
        title: 'Revise os campos',
        message: errors.join('\n\n'),
        danger: true,
        confirmLabel: 'Corrigir campos',
      });
      return;
    }
    try {
      await onSave(draft);
    } catch (failure) {
      setError((failure as Error).message);
      if (failure instanceof DuplicateMedicationError)
        setValidationDialog({
          title: 'Medicamento já cadastrado',
          message: duplicateMedicationMessage,
          danger: true,
          confirmLabel: 'Voltar ao formulário',
        });
    }
  };
  const back = () => {
    if (busy) return;
    if (JSON.stringify(draft) !== initialValue.current) setDiscard(true);
    else onBack();
  };
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => listener.remove();
  }, [busy, draft, onBack]);
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Page title={initial ? 'Editar medicamento' : 'Novo medicamento'} onBack={back}>
        <Field
          label="Nome do medicamento"
          error={fieldErrors.name}
          value={draft.name}
          onChangeText={(text) => update('name', text)}
          placeholder="Nome do medicamento"
          editable={!busy}
          maxLength={120}
        />
        <Field
          label="Dosagem (opcional)"
          hint="Se não souber, deixe em branco."
          value={draft.dosage}
          onChangeText={(text) => update('dosage', text)}
          placeholder="Ex.: 50 mg"
          editable={!busy}
          maxLength={60}
        />
        <QuantityField
          value={draft.quantity}
          error={fieldErrors.quantity}
          disabled={busy}
          onChange={(text) => update('quantity', text)}
        />
        <Field
          label="Horário diário"
          error={fieldErrors.time}
          hint="Formato de 24 horas. Ex.: 08:30."
          value={draft.time}
          onChangeText={(text) => update('time', formatTimeInput(text))}
          placeholder="HH:MM"
          editable={!busy}
          autoCapitalize="none"
          keyboardType="number-pad"
          inputMode="numeric"
        />
        <InfoRow label="Frequência" value="Todos os dias" />
        <View style={ui.row}>
          <Icon icon={Bell} />
          <View style={ui.grow}>
            <Text style={ui.label}>Receber lembrete</Text>
            <Text style={ui.caption}>No horário cadastrado</Text>
          </View>
          <Toggle
            label="Receber lembrete"
            value={draft.reminderEnabled}
            disabled={busy}
            onValueChange={(enabled) => update('reminderEnabled', enabled)}
          />
        </View>
        <Field
          label="Observações (opcional)"
          multiline
          value={draft.notes}
          onChangeText={(text) => update('notes', text)}
          placeholder="Orientações da sua prescrição"
          editable={!busy}
          maxLength={500}
        />
        {!!error && <Notice text={error} error />}
        <Button title="Salvar medicamento" icon={Check} busy={busy} onPress={submit} />
        <Button title="Cancelar" secondary disabled={busy} onPress={back} />
      </Page>
      <Dialog value={validationDialog} close={() => setValidationDialog(null)} />
      <Dialog
        value={
          discard
            ? {
                title: 'Descartar alterações?',
                message:
                  'Você tem alterações que ainda não foram salvas. Se sair agora, elas serão perdidas.',
                danger: true,
                confirmLabel: 'Descartar',
                cancelLabel: 'Continuar editando',
                onConfirm: onBack,
              }
            : null
        }
        close={() => setDiscard(false)}
      />
    </KeyboardAvoidingView>
  );
}

function History({
  medications,
  logs,
  date,
  onCorrect,
}: {
  medications: Medication[];
  logs: DoseLogWithMedication[];
  date: string;
  onCorrect: (id: number, takenAt: string) => Promise<void>;
}) {
  const [days, setDays] = useState(1);
  const period = logs.filter(
    (log) => log.scheduledDate >= startDate(days) && log.scheduledDate <= date,
  );
  const taken = period.filter((log) => log.status === 'taken').length;
  const missed = period.filter((log) => log.status === 'missed').length;
  const rows: DoseLogWithMedication[] = [...period];
  if (days === 1)
    for (const medication of medications.filter((m) => m.active)) {
      if (!rows.some((row) => row.medicationId === medication.id))
        rows.push({
          id: -medication.id,
          medicationId: medication.id,
          scheduledDate: date,
          status: 'pending',
          medicationName: medication.name,
          dosage: medication.dosage,
          quantity: medication.quantity,
          time: medication.time,
        });
    }
  rows.sort(
    (a, b) => b.scheduledDate.localeCompare(a.scheduledDate) || a.time.localeCompare(b.time),
  );
  const groups = new Map<string, DoseLogWithMedication[]>();
  for (const row of rows) {
    const group = groups.get(row.scheduledDate);
    if (group) group.push(row);
    else groups.set(row.scheduledDate, [row]);
  }
  return (
    <Page title="Histórico" subtitle="Acompanhe as doses que você registrou">
      <View accessibilityRole="tablist" style={s.segments}>
        {[1, 7, 30].map((value) => (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityState={{ selected: value === days }}
            onPress={() => setDays(value)}
            style={[s.segment, days === value && { backgroundColor: c.surface }]}
          >
            <Text style={[ui.label, { color: value === days ? c.primary : c.muted }]}>
              {value === 1 ? 'Hoje' : `${value} dias`}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={ui.body}>
        {taken} {taken === 1 ? 'dose tomada' : 'doses tomadas'} · {missed}{' '}
        {missed === 1 ? 'não tomada' : 'não tomadas'} no período
      </Text>
      {!rows.length ? (
        <Empty
          icon={HistoryIcon}
          title="Nenhum registro neste período"
          body="Quando você registrar uma dose, ela aparecerá aqui."
        />
      ) : (
        [...groups].map(([day, entries]) => (
          <View key={day} style={{ gap: 8 }}>
            <Text accessibilityRole="header" style={s.dayHeading}>
              {day === date
                ? 'Hoje'
                : new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
            </Text>
            {entries.map((row) => (
              <View key={`${row.medicationId}-${row.scheduledDate}`} style={s.historyRow}>
                <View style={ui.row}>
                  <View style={ui.grow}>
                    <Text style={ui.subtitle}>{row.medicationName}</Text>
                    <Text style={ui.body}>{medicationDescription(row)}</Text>
                  </View>
                  <Status status={row.status} />
                </View>
                <View style={ui.row}>
                  <Icon icon={Clock3} size={16} color={c.muted} />
                  <Text style={ui.caption}>Horário da dose: {row.time}</Text>
                </View>
                {row.confirmedAt && (
                  <Text style={ui.caption}>
                    Registrado às{' '}
                    {new Date(row.confirmedAt).toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                )}
                {row.autoMissed && (
                  <Text style={ui.caption}>Prazo encerrado sem confirmação da dose.</Text>
                )}
                {row.takenLateAt && (
                  <Text style={ui.body}>
                    Tomada fora do horário: {new Date(row.takenLateAt).toLocaleString('pt-BR')}.
                    Horário informado por você.
                  </Text>
                )}
                {row.correctedAt && (
                  <Text style={ui.caption}>
                    Histórico corrigido em {new Date(row.correctedAt).toLocaleString('pt-BR')}.
                  </Text>
                )}
                {row.status === 'missed' && <HistoryCorrection row={row} onSave={onCorrect} />}
              </View>
            ))}
          </View>
        ))
      )}
    </Page>
  );
}
function Profile({
  user,
  name,
  busy,
  onSave,
  onLogout,
  onSettings,
}: {
  user: User;
  name: string;
  busy: boolean;
  onSave: (name: string) => Promise<void>;
  onLogout: () => void;
  onSettings: () => void;
}) {
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState('');
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    `${words[0]?.charAt(0) ?? 'M'}${words.length > 1 ? (words[words.length - 1]?.charAt(0) ?? '') : ''}`.toLocaleUpperCase(
      'pt-BR',
    );
  const changed = draft.trim() !== name;
  return (
    <Page title="Seu perfil" subtitle="Um espaço para cuidar da sua conta">
      <View style={[s.card, ui.row]}>
        <View accessible={false} style={s.profileMark}>
          <Text style={s.initials}>{initials}</Text>
        </View>
        <View style={ui.grow}>
          <Text style={ui.subtitle}>{name || 'Sua conta MedCare'}</Text>
          <Text style={ui.caption}>Sua rotina, bem cuidada</Text>
        </View>
      </View>
      <Button
        title="Configurações"
        icon={Settings}
        secondary
        disabled={busy}
        onPress={onSettings}
      />
      <View style={s.card}>
        <Text accessibilityRole="header" style={ui.subtitle}>
          Dados da conta
        </Text>
        <Field
          label="Nome"
          value={draft}
          onChangeText={setDraft}
          editable={!busy}
          maxLength={120}
        />
        <Text style={ui.caption}>É assim que vamos chamar você no aplicativo.</Text>
        <Text style={ui.label}>E-mail de acesso</Text>
        <Text selectable style={ui.body}>
          {user.email ?? 'Não informado'}
        </Text>
        <Text style={ui.caption}>Este é o endereço usado para entrar na sua conta.</Text>
        <Button
          title="Salvar nome"
          icon={Check}
          busy={busy}
          disabled={!changed || !draft.trim()}
          onPress={async () => {
            setError('');
            try {
              await onSave(draft);
            } catch (failure) {
              setError((failure as Error).message);
            }
          }}
        />
        {changed && (
          <Button
            title="Cancelar alterações"
            secondary
            disabled={busy}
            onPress={() => {
              setDraft(name);
              setError('');
            }}
          />
        )}
        {!!error && <Notice text={error} error />}
      </View>
      <View style={s.card}>
        <View style={ui.row}>
          <Icon icon={ShieldCheck} color={c.success} />
          <Text accessibilityRole="header" style={ui.subtitle}>
            Seus dados
          </Text>
        </View>
        <Text style={ui.body}>
          Seus medicamentos e registros ficam salvos na sua conta. Ao sair, a cópia dos dados
          guardada neste aparelho é apagada e os lembretes são desativados.
        </Text>
      </View>
      <Button title="Sair da conta" icon={LogOut} danger disabled={busy} onPress={onLogout} />
      <Text style={[ui.caption, { textAlign: 'center' }]}>MedCare · Versão 1.0.0</Text>
    </Page>
  );
}
function MedicationRow({
  medication,
  status,
  onPress,
}: {
  medication: Medication;
  status?: DoseStatus;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${medication.name}, ${medication.time}`}
      onPress={onPress}
      style={({ pressed }) => [
        s.listRow,
        status && [s.doseRow, { borderColor: doseColors[status].border }],
        pressed && { backgroundColor: status ? doseColors[status].background : c.background },
      ]}
    >
      {status ? (
        <View style={[s.statusDot, { backgroundColor: doseColors[status].color }]} />
      ) : (
        <View style={s.medIcon}>
          <Icon icon={Pill} />
        </View>
      )}
      <View style={ui.grow}>
        <Text style={ui.subtitle}>{medication.name}</Text>
        <Text style={ui.body}>{medicationDescription(medication)}</Text>
        <Text style={ui.caption}>{medication.time} · Diário</Text>
      </View>
      {status ? (
        <Status status={status} home />
      ) : (
        <Icon icon={medication.reminderEnabled ? Bell : BellOff} size={18} color={c.muted} />
      )}
    </Pressable>
  );
}
const doseColors = {
  taken: { color: c.success, background: c.successLight, border: 'rgba(46,139,87,0.7)' },
  missed: { color: c.danger, background: c.dangerLight, border: 'rgba(211,93,93,0.7)' },
  pending: { color: c.primary, background: c.primaryLight, border: 'rgba(112,64,207,0.7)' },
};
function Status({ status, home = false }: { status: DoseStatus; home?: boolean }) {
  const color = home
    ? doseColors[status].color
    : status === 'taken'
      ? c.success
      : status === 'missed'
        ? c.danger
        : c.warning;
  return (
    <View
      style={[
        s.status,
        {
          backgroundColor: home
            ? doseColors[status].background
            : status === 'taken'
              ? c.successLight
              : status === 'missed'
                ? c.dangerLight
                : '#FFF5DB',
        },
      ]}
    >
      <Icon
        icon={status === 'taken' ? Check : status === 'missed' ? X : Clock3}
        size={14}
        color={color}
      />
      <Text style={{ color, fontSize: 13, lineHeight: 18, fontWeight: '600', flexShrink: 1 }}>
        {status === 'taken' ? 'Tomada' : status === 'missed' ? 'Não tomada' : 'Pendente'}
      </Text>
    </View>
  );
}
function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.infoRow}>
      <Text style={[ui.body, { flex: 1 }]}>{label}</Text>
      <Text style={[ui.label, { flex: 2, textAlign: 'right' }]}>{value}</Text>
    </View>
  );
}
const s = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  topbar: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: c.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  logout: {
    minHeight: 44,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(211,93,93,0.28)',
    backgroundColor: c.dangerLight,
  },
  banner: { paddingHorizontal: 20, paddingTop: 10 },
  successBanner: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    padding: 14,
    backgroundColor: c.successLight,
  },
  nav: {
    alignItems: 'center',
    borderTopWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: c.surface,
  },
  navItems: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  navItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 58,
  },
  navIcon: {
    width: 44,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: { fontSize: 12, lineHeight: 18, color: c.muted, textAlign: 'center' },
  card: {
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 14,
    backgroundColor: c.surface,
  },
  summary: { paddingVertical: 22, gap: 16, borderBottomWidth: 1, borderColor: c.border },
  summaryCount: { fontSize: 32, lineHeight: 40, fontWeight: '700', color: c.text },
  progress: { height: 6, backgroundColor: c.successLight, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: c.success, borderRadius: 3 },
  stats: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 92 },
  statNumber: { fontSize: 23, fontWeight: '700', color: c.text },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderColor: c.border,
  },
  medicationCard: { padding: 14, gap: 12, borderRadius: 16, borderWidth: 1, borderColor: c.border },
  doseRow: {
    paddingHorizontal: 12,
    borderWidth: 1.5,
    borderBottomWidth: 1.5,
    borderRadius: 14,
    backgroundColor: c.surface,
    gap: 10,
  },
  statusDot: { width: 12, height: 12, borderRadius: 6, flexShrink: 0 },
  medIcon: {
    width: 42,
    height: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.primaryLight,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: 116,
    flexShrink: 0,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: c.border,
  },
  detailMark: {
    width: 76,
    height: 76,
    alignSelf: 'center',
    backgroundColor: c.primaryLight,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doseHero: { alignItems: 'center', gap: 14, paddingVertical: 18 },
  doseTime: { fontSize: 40, lineHeight: 48, fontWeight: '700', color: c.primary },
  segments: { flexDirection: 'row', padding: 4, borderRadius: 8, backgroundColor: c.background },
  segment: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 6 },
  historyRow: { gap: 10, paddingVertical: 16, borderBottomWidth: 1, borderColor: c.border },
  dayHeading: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
    color: c.text,
    backgroundColor: c.background,
    padding: 12,
    borderRadius: 8,
  },
  profileMark: {
    width: 56,
    height: 56,
    backgroundColor: c.primaryLight,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontSize: 22, fontWeight: '700', color: c.primary },
});
