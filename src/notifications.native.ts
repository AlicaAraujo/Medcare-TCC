import type * as Expo from 'expo-notifications';
import {
  readDoseReminder,
  saveDoseReminder,
  nextSnoozeState,
  cancelReminderDeadlines,
  type DoseReminderState,
} from './doseReminderState';
import { notificationDriver as Notifications, alarmAvailable } from './notificationDriver';
export {
  alarmPermission,
  openAlarmSettings,
  openFullScreenSettings,
  installationMessage,
  androidAlarms,
} from './notificationDriver';
import { Platform } from 'react-native';
import { reminderDismissed } from './reminderLifecycle';
import type { DoseLog, Medication } from './types';
import { localDate, validTime } from './domain';
import {
  reminderActions,
  reminderCategory,
  reminderEvent,
  type ReminderEvent,
} from './reminderEvents';
import {
  planRepeatAlerts,
  reminderDefaults,
  type ReminderPreferences,
} from './reminderPreferences';

export const notificationsSupported = true;
Notifications.setNotificationHandler({
  handleNotification: async (notification) => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: notification.request.content.data?.sound !== false,
    shouldSetBadge: false,
  }),
});
export async function notificationPermission() {
  if (!alarmAvailable) return 'unavailable';
  const permission = await Notifications.getPermissionsAsync();
  return permission.granted ? 'granted' : permission.canAskAgain ? 'undetermined' : 'denied';
}
let useDefaultChannel = false;
export function notificationChannelFallback() {
  return useDefaultChannel;
}
const channelId = (p: ReminderPreferences) =>
  useDefaultChannel ? undefined : 'medicamentos-s' + Number(p.sound) + '-v' + Number(p.vibration);
async function requestPermission(p: ReminderPreferences) {
  await Notifications.setNotificationCategoryAsync(reminderCategory, [
    {
      identifier: reminderActions.taken,
      buttonTitle: 'Tomei',
      options: { opensAppToForeground: true },
    },
    {
      identifier: reminderActions.snooze,
      buttonTitle: `Adiar ${p.interval} min`,
      options: { opensAppToForeground: true },
    },
    {
      identifier: reminderActions.missed,
      buttonTitle: 'Não tomei',
      options: { opensAppToForeground: true, isDestructive: true },
    },
  ]);
  // Android preserva as configurações dos canais; cada combinação usa um canal próprio.
  if (Platform.OS === 'android' && !useDefaultChannel) {
    try {
      await Notifications.setNotificationChannelAsync(channelId(p)!, {
        name:
          'Medicamentos · ' +
          (p.sound ? 'com som' : 'sem som') +
          ' · ' +
          (p.vibration ? 'com vibração' : 'sem vibração'),
        importance: Notifications.AndroidImportance.HIGH,
        sound: p.sound ? 'default' : null,
        enableVibrate: p.vibration,
        vibrationPattern: p.vibration ? [0, 250, 250, 250] : [0],
      });
    } catch (failure) {
      const message = String((failure as { message?: string })?.message ?? '');
      if (
        !/NotificationsChannelsProvider/.test(message) ||
        !/null|NullPointerException/.test(message)
      )
        throw failure;
      // O construtor Android do Expo cria seu canal padrão sem consultar esse provider.
      useDefaultChannel = true;
    }
  }
  const permission = await Notifications.getPermissionsAsync();
  if (permission.granted) return true;
  if (!permission.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}
export async function clearNotifications() {
  await Notifications.cancelAllScheduledNotificationsAsync();
  await cancelReminderDeadlines();
}
export async function cancelMedication(id: number) {
  await cancelReminderDeadlines(id);
  for (const n of await Notifications.getAllScheduledNotificationsAsync()) {
    if (n.content.data?.medicationId === id)
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
}
export async function cancelDoseSnoozes(id: number, date = localDate()) {
  for (const n of await Notifications.getAllScheduledNotificationsAsync()) {
    const data = n.content.data ?? {};
    if (
      data.medicationId === id &&
      (data.snoozed || data.repeat || data.expiry) &&
      data.date === date
    )
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
}
export async function finishDoseReminder(userId: string, id: number, date: string) {
  await cancelDoseSnoozes(id, date);
  for (const n of await Notifications.getPresentedNotificationsAsync()) {
    const event = reminderEvent(n.request.identifier, n.request.content.data ?? {}, n.date);
    if (event?.userId === userId && event.medicationId === id && event.scheduledDate === date)
      await Notifications.dismissNotificationAsync(n.request.identifier);
  }
}
export function watchReminders(userId: string, onEvent: (event: ReminderEvent) => void) {
  let active = true;
  const seen = new Set<string>();
  const receive = (n: Expo.Notification, action?: string) => {
    if (n.request.content.data?.expiry) return;
    const event = reminderEvent(n.request.identifier, n.request.content.data ?? {}, n.date, action);
    if (!active || !event || event.userId !== userId) return;
    const key = `${event.identifier}:${n.date}:${event.action}`;
    if (seen.has(key)) return;
    seen.add(key);
    onEvent(event);
  };
  const incoming = Notifications.addNotificationReceivedListener((n) => receive(n));
  const responses = Notifications.addNotificationResponseReceivedListener((r) =>
    receive(r.notification, r.actionIdentifier),
  );
  void Notifications.getLastNotificationResponseAsync()
    .then((r) => {
      if (r) receive(r.notification, r.actionIdentifier);
    })
    .catch(() => {});
  return () => {
    active = false;
    incoming.remove();
    responses.remove();
  };
}
export async function dismissReminder(identifier: string) {
  reminderDismissed(identifier);
  await Notifications.dismissNotificationAsync(identifier);
  const last = await Notifications.getLastNotificationResponseAsync();
  if (last?.notification.request.identifier === identifier)
    await Notifications.clearLastNotificationResponseAsync();
}
export async function syncNotifications(
  userId: string,
  medications: Medication[],
  preferences = reminderDefaults,
  logs: DoseLog[] = [],
) {
  if (!preferences.enabled) {
    await clearNotifications();
    return true;
  }
  const desired = medications.filter((m) => m.active && m.reminderEnabled && validTime(m.time));
  if (desired.length > 60) throw new Error('O limite de lembretes deste aparelho foi atingido.');
  const signature = JSON.stringify(preferences);
  const plannedStates = new Map<string, DoseReminderState>();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const plans: {
    key: string;
    content: Expo.NotificationContentInput;
    trigger: Expo.DailyTriggerInput | Expo.DateTriggerInput;
  }[] = [];
  for (const m of desired) {
    const [hour, minute] = m.time.split(':').map(Number);
    const completedToday = logs.some(
      (log) =>
        log.medicationId === m.id && log.scheduledDate === localDate() && log.status !== 'pending',
    );
    const notBefore = new Date();
    notBefore.setDate(notBefore.getDate() + 1);
    notBefore.setHours(hour!, minute!, 0, 0);
    plans.push({
      key:
        'daily:' +
        m.id +
        ':' +
        m.time +
        ':' +
        signature +
        (completedToday ? ':after:' + localDate() : ''),
      content: {
        title: 'Hora da medicação',
        body: 'Registre sua dose ou escolha quando lembrar novamente.',
        categoryIdentifier: reminderCategory,
        color: '#946000',
        sound: preferences.sound ? 'default' : false,
        data: {
          userId,
          medicationId: m.id,
          time: m.time,
          sound: preferences.sound,
          ...(completedToday ? { notBefore: notBefore.getTime() } : {}),
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: hour!,
        minute: minute!,
        channelId: channelId(preferences),
      },
    });
  }
  // Reserva espaço para teste e adiamento. Repetições são renovadas ao abrir/retomar o app.
  for (const alert of planRepeatAlerts(
    desired,
    logs,
    preferences,
    new Date(),
    Math.floor((60 - plans.length) / 2),
  )) {
    const medication = desired.find((m) => m.id === alert.medicationId)!;
    const stateKey = `${medication.id}:${alert.scheduledDate}`;
    let state =
      plannedStates.get(stateKey) ??
      (await readDoseReminder(userId, medication.id, alert.scheduledDate));
    if (state?.manual || state?.stopped) continue;
    if (
      !state ||
      state.synced ||
      state.time !== medication.time ||
      state.limit !== preferences.limit ||
      state.interval !== preferences.interval
    ) {
      state = {
        userId,
        medicationId: medication.id,
        date: alert.scheduledDate,
        time: medication.time,
        count: 0,
        limit: preferences.limit,
        interval: preferences.interval,
        manual: false,
        deadline: 0,
        stopped: false,
        synced: false,
      };
      plannedStates.set(stateKey, state);
    }
    if (
      scheduled.some(
        (n) =>
          n.content.data?.userId === userId &&
          n.content.data?.snoozed &&
          n.content.data?.medicationId === alert.medicationId &&
          n.content.data?.date === alert.scheduledDate &&
          n.content.data?.signature === signature &&
          n.content.data?.time === desired.find((m) => m.id === alert.medicationId)?.time,
      )
    )
      continue;
    plans.push({
      key: 'repeat:' + alert.medicationId + ':' + alert.at + ':' + signature,
      content: {
        title: 'Lembrete da sua dose',
        body: 'Sua dose continua pendente. Registre ou adie o lembrete.',
        categoryIdentifier: reminderCategory,
        color: '#946000',
        sound: preferences.sound ? 'default' : false,
        data: {
          userId,
          medicationId: alert.medicationId,
          date: alert.scheduledDate,
          time: medication.time,
          repeat: true,
          at: alert.at,
          sound: preferences.sound,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(alert.at),
        channelId: channelId(preferences),
      },
    });
    if (alert.index === preferences.limit) {
      state = { ...state, deadline: alert.at + preferences.interval * 60000 };
      plannedStates.set(stateKey, state);
      plans.push({
        key: `expiry:${medication.id}:${state.deadline}:${signature}`,
        content: {
          title: 'Prazo do lembrete encerrado',
          categoryIdentifier: reminderCategory,
          sound: false,
          data: {
            userId,
            medicationId: medication.id,
            time: medication.time,
            date: alert.scheduledDate,
            expiry: true,
            signature,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(state.deadline),
          channelId: channelId(preferences),
        },
      });
    }
  }
  const wanted = new Set(plans.map((plan) => plan.key));
  const retained = new Set<string>();
  for (const n of scheduled) {
    const data = n.content.data ?? {};
    const medication = desired.find((m) => m.id === data.medicationId);
    const recorded = logs.some(
      (log) =>
        log.medicationId === data.medicationId &&
        log.scheduledDate === data.date &&
        log.status !== 'pending',
    );
    if (
      data.userId === userId &&
      data.signature === signature &&
      (data.test ||
        ((data.snoozed || data.expiry) && medication && data.time === medication.time && !recorded))
    ) {
      if (typeof data.key === 'string') retained.add(data.key);
      continue;
    }
    if (
      data.userId === userId &&
      typeof data.key === 'string' &&
      n.content.categoryIdentifier === reminderCategory &&
      wanted.has(data.key) &&
      !retained.has(data.key)
    )
      retained.add(data.key);
    else await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  if (!plans.length) return true;
  if (!(await requestPermission(preferences))) return false;
  for (const plan of plans) {
    if (retained.has(plan.key)) continue;
    await Notifications.scheduleNotificationAsync({
      content: { ...plan.content, data: { ...plan.content.data, key: plan.key, signature } },
      trigger: { ...plan.trigger, channelId: channelId(preferences) },
    });
  }
  for (const state of plannedStates.values()) await saveDoseReminder(state);
  return true;
}
export async function repeatCoverage() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const dates = scheduled
    .filter((n) => n.content.data?.repeat)
    .map((n) => Number(n.content.data?.at))
    .filter(Number.isFinite);
  return dates.length ? new Date(Math.max(...dates)) : null;
}
export async function scheduleTestNotification(
  userId: string,
  preferences = reminderDefaults,
  seconds = 10,
) {
  if (!(await requestPermission(preferences)))
    throw new Error('Permita as notificações nas configurações do celular.');
  for (const n of await Notifications.getAllScheduledNotificationsAsync()) {
    if (n.content.data?.test) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Teste do MedCare',
      body: 'Toque para conhecer as ações do lembrete. Nenhuma dose será registrada.',
      categoryIdentifier: reminderCategory,
      color: '#946000',
      sound: preferences.sound ? 'default' : false,
      data: {
        userId,
        test: true,
        sound: preferences.sound,
        signature: JSON.stringify(preferences),
      },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds,
      channelId: channelId(preferences),
    },
  });
}
export async function scheduleSnooze(
  userId: string,
  medication: Medication,
  preferences = reminderDefaults,
  date = localDate(),
) {
  const state = nextSnoozeState(
    await readDoseReminder(userId, medication.id, date),
    userId,
    medication,
    date,
    preferences.limit,
    preferences.interval,
  );
  if (!preferences.enabled) throw new Error('Permita lembretes gerais antes de adiar um aviso.');
  if (!(await requestPermission(preferences)))
    throw new Error('Permita as notificações nas configurações do celular.');
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  const replaced = pending.filter(
    (n) =>
      n.content.data?.userId === userId &&
      n.content.data?.medicationId === medication.id &&
      n.content.data?.date === date &&
      (n.content.data?.snoozed || n.content.data?.repeat || n.content.data?.expiry),
  );
  // Não apaga adiamentos de outros medicamentos para abrir espaço no sistema.
  if (pending.length >= 63)
    throw new Error(
      'O limite de lembretes deste aparelho foi atingido. Aguarde um aviso antes de adiar outro.',
    );
  const identifier = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Lembrete adiado',
      body: 'Hora de conferir sua dose. Registre ou adie novamente.',
      categoryIdentifier: reminderCategory,
      color: '#946000',
      sound: preferences.sound ? 'default' : false,
      data: {
        userId,
        medicationId: medication.id,
        time: medication.time,
        snoozed: true,
        date,
        sound: preferences.sound,
        signature: JSON.stringify(preferences),
      },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: preferences.interval * 60,
      channelId: channelId(preferences),
    },
  });
  try {
    if (state.deadline)
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Prazo do lembrete encerrado',
          sound: false,
          data: {
            userId,
            medicationId: medication.id,
            time: medication.time,
            date,
            expiry: true,
            signature: JSON.stringify(preferences),
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(state.deadline),
          channelId: channelId(preferences),
        },
      });
    await saveDoseReminder(state);
  } catch (error) {
    await Notifications.cancelScheduledNotificationAsync(identifier);
    throw error;
  }
  // Só retira os avisos anteriores depois que o novo adiamento foi agendado.
  for (const n of replaced) await Notifications.cancelScheduledNotificationAsync(n.identifier);
}
