import notifee, {
  AlarmType,
  AndroidCategory,
  AndroidImportance,
  AndroidNotificationSetting,
  AndroidVisibility,
  AuthorizationStatus,
  EventType,
  RepeatFrequency,
  TriggerType,
  type Notification,
  type TimestampTrigger,
} from '@notifee/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import type * as Expo from 'expo-notifications';
import { syncExpiredDoses } from './doseReminderSync';
import { localDate } from './domain';
import { readDoseReminder } from './doseReminderState';
import { reminderDismissed } from './reminderLifecycle';

const prefix = '@medcare/alarm-event/';
type Delivered = {
  date: number;
  request: { identifier: string; content: Expo.NotificationContentInput };
  actionIdentifier?: string;
};
const actions: { identifier: string; buttonTitle: string }[] = [];
const incoming = new Set<(n: Delivered) => void>();
const responses = new Set<(r: { notification: Delivered; actionIdentifier: string }) => void>();

function content(n: Notification): Expo.NotificationContentInput {
  try {
    return JSON.parse(String(n.data?.medcareContent));
  } catch {
    return {};
  }
}
function delivered(n: Notification, date = Date.now()): Delivered {
  return { date, request: { identifier: n.id!, content: content(n) } };
}
async function readDelivered(n: Notification): Promise<Delivered> {
  const stored = await AsyncStorage.getItem(prefix + n.id);
  if (stored) return JSON.parse(stored);
  // O disparo recorrente conserva o ID; a data da dose é a última ocorrência, não o dia do toque.
  const data = content(n).data;
  const date = new Date(Number(n.data?.scheduledAt) || Date.now());
  if (n.data?.daily === 'true' && typeof data?.time === 'string') {
    const [hour, minute] = data.time.split(':').map(Number);
    date.setTime(Date.now());
    date.setHours(hour!, minute!, 0, 0);
    if (date.getTime() > Date.now()) date.setDate(date.getDate() - 1);
  }
  return delivered(n, date.getTime());
}
async function handle(type: EventType, n?: Notification, action?: string) {
  if (!n?.id || !n.data?.medcareContent) return;
  const data = content(n).data;
  if (data?.expiry) {
    // Descartar o aviso também gera eventos; só a entrega encerra a dose.
    if (type !== EventType.DELIVERED) return;
    await syncExpiredDoses(String(data.userId)).catch(console.warn);
    await removeDisplayed(n.id).catch(console.warn);
    for (const item of await notifee.getDisplayedNotifications()) {
      const other = content(item.notification).data;
      if (
        other &&
        other.userId === data.userId &&
        other.medicationId === data.medicationId &&
        String(other.date ?? localDate()) === data.date
      ) {
        await removeDisplayed(item.notification.id!).catch(console.warn);
        reminderDismissed(item.notification.id!);
      }
    }
    return;
  }
  if (data?.userId && data.medicationId) {
    const state = await readDoseReminder(
      String(data.userId),
      Number(data.medicationId),
      String(data.date ?? localDate()),
    );
    if (state?.stopped || (state?.deadline && state.deadline <= Date.now())) {
      await removeDisplayed(n.id);
      await syncExpiredDoses(String(data.userId)).catch(console.warn);
      return;
    }
  }
  if (type === EventType.DISMISSED) {
    await AsyncStorage.removeItem(prefix + n.id);
    return;
  }
  if (![EventType.DELIVERED, EventType.PRESS, EventType.ACTION_PRESS].includes(type)) return;
  const event = type === EventType.DELIVERED ? delivered(n) : await readDelivered(n);
  if (type !== EventType.DELIVERED) event.actionIdentifier = action ?? 'default';
  await AsyncStorage.setItem(prefix + n.id, JSON.stringify(event));
  if (AppState.currentState !== 'active') return;
  if (event.actionIdentifier)
    responses.forEach((cb) =>
      cb({ notification: event, actionIdentifier: event.actionIdentifier! }),
    );
  else incoming.forEach((cb) => cb(event));
}
// Registrado no ponto de entrada, antes de montar o React: também atende inicialização a frio.
notifee.onBackgroundEvent(({ type, detail }) =>
  handle(type, detail.notification, detail.pressAction?.id),
);
notifee.onForegroundEvent(({ type, detail }) => {
  void handle(type, detail.notification, detail.pressAction?.id).catch(console.warn);
});
async function replay() {
  for (const { notification } of await notifee.getDisplayedNotifications()) {
    if (!notification.data?.medcareContent) continue;
    const data = content(notification).data;
    if (data?.expiry) continue;
    if (data?.userId && data.medicationId) {
      const state = await readDoseReminder(
        String(data.userId),
        Number(data.medicationId),
        String(data.date ?? localDate()),
      );
      if (state?.stopped || (state?.deadline && state.deadline <= Date.now())) {
        await removeDisplayed(notification.id!);
        continue;
      }
    }
    const event = await readDelivered(notification);
    if (event.actionIdentifier)
      responses.forEach((cb) =>
        cb({ notification: event, actionIdentifier: event.actionIdentifier! }),
      );
    else incoming.forEach((cb) => cb(event));
  }
}
AppState.addEventListener('change', (state) => {
  if (state === 'active') void replay().catch(console.warn);
});

export async function alarmPermission() {
  const settings = await notifee.getNotificationSettings();
  return settings.android.alarm === AndroidNotificationSetting.ENABLED ? 'granted' : 'denied';
}
export async function openAlarmSettings() {
  await notifee.openAlarmPermissionSettings();
}
async function permission(request = false) {
  const settings = request
    ? await notifee.requestPermission()
    : await notifee.getNotificationSettings();
  return {
    granted: settings.authorizationStatus >= AuthorizationStatus.AUTHORIZED,
    canAskAgain: true,
  };
}
async function removeDisplayed(id: string) {
  // Cancelar apenas o aviso visível preserva o alarme diário de amanhã.
  await notifee.cancelDisplayedNotification(id);
  await AsyncStorage.removeItem(prefix + id);
}

export const androidNotifications = {
  AndroidImportance: { HIGH: AndroidImportance.HIGH },
  SchedulableTriggerInputTypes: { DAILY: 'daily', DATE: 'date', TIME_INTERVAL: 'timeInterval' },
  setNotificationHandler() {},
  async setNotificationCategoryAsync(_id: string, value: typeof actions) {
    actions.splice(0, actions.length, ...value);
  },
  async setNotificationChannelAsync(id: string, value: Expo.NotificationChannelInput) {
    await notifee.createChannel({
      id,
      name: value.name ?? 'Alarmes de medicamentos',
      importance: AndroidImportance.HIGH,
      sound: value.sound === null ? undefined : 'default',
      vibration: value.enableVibrate,
      vibrationPattern: value.enableVibrate ? [250, 250] : undefined,
    });
    if (await notifee.isChannelBlocked(id))
      throw new Error('Permita o canal de alarmes nas configurações de notificações do MedCare.');
  },
  getPermissionsAsync: () => permission(),
  requestPermissionsAsync: () => permission(true),
  async scheduleNotificationAsync(request: Expo.NotificationRequestInput) {
    if ((await alarmPermission()) !== 'granted') throw new Error('SCHEDULE_EXACT_ALARM');
    const input = request.trigger as
      Expo.DailyTriggerInput | Expo.DateTriggerInput | Expo.TimeIntervalTriggerInput;
    const date = new Date();
    let daily = false;
    if (input.type === 'daily') {
      daily = true;
      date.setHours(input.hour, input.minute, 0, 0);
      if (date.getTime() <= Date.now()) date.setDate(date.getDate() + 1);
      const notBefore = Number(request.content.data?.notBefore);
      if (Number.isFinite(notBefore) && notBefore > date.getTime()) date.setTime(notBefore);
    } else if (input.type === 'date') date.setTime(new Date(input.date).getTime());
    else if (input.type === 'timeInterval') date.setTime(Date.now() + input.seconds * 1000);
    else throw new Error('Tipo de alarme não suportado.');
    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: date.getTime(),
      alarmManager: { type: AlarmType.SET_ALARM_CLOCK },
      ...(daily ? { repeatFrequency: RepeatFrequency.DAILY } : {}),
    };
    if (request.content.data?.expiry) {
      const channelId = await notifee.createChannel({
        id: 'dose-expiry',
        name: 'Atualizações do histórico',
        importance: AndroidImportance.LOW,
        vibration: false,
      });
      return notifee.createTriggerNotification(
        {
          title: 'Prazo do lembrete encerrado',
          data: { medcareContent: JSON.stringify(request.content) },
          android: {
            channelId,
            importance: AndroidImportance.LOW,
            autoCancel: true,
            timeoutAfter: 1000,
          },
        },
        trigger,
      );
    }
    return notifee.createTriggerNotification(
      {
        title: request.content.title ?? 'MedCare',
        body: request.content.body ?? '',
        data: {
          medcareContent: JSON.stringify(request.content),
          scheduledAt: String(date.getTime()),
          daily: String(daily),
        },
        android: {
          channelId: input.channelId!,
          category: AndroidCategory.ALARM,
          importance: AndroidImportance.HIGH,
          color: '#946000',
          visibility: AndroidVisibility.PUBLIC,
          loopSound: request.content.sound !== false,
          ongoing: true,
          autoCancel: false,
          timeoutAfter: 120000,
          pressAction: { id: 'default', launchActivity: 'br.uesc.medcare.MedCareAlarmActivity' },
          fullScreenAction: { id: 'alarm', launchActivity: 'br.uesc.medcare.MedCareAlarmActivity' },
          actions: actions.map((a) => ({
            title: a.buttonTitle,
            pressAction: {
              id: a.identifier,
              launchActivity: 'br.uesc.medcare.MedCareAlarmActivity',
            },
          })),
        },
      },
      trigger,
    );
  },
  async getAllScheduledNotificationsAsync() {
    return (await notifee.getTriggerNotifications())
      .filter((n) => n.notification.data?.medcareContent)
      .map((n) => ({
        identifier: n.notification.id!,
        content: content(n.notification),
        trigger: n.trigger,
      }));
  },
  async cancelScheduledNotificationAsync(id: string) {
    await notifee.cancelTriggerNotification(id);
  },
  async cancelAllScheduledNotificationsAsync() {
    const pending = await this.getAllScheduledNotificationsAsync();
    for (const n of pending) await notifee.cancelTriggerNotification(n.identifier);
    for (const { notification } of await notifee.getDisplayedNotifications())
      if (notification.data?.medcareContent) await removeDisplayed(notification.id!);
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  },
  async getPresentedNotificationsAsync() {
    const shown = await notifee.getDisplayedNotifications();
    return Promise.all(
      shown
        .filter((n) => n.notification.data?.medcareContent)
        .map((n) => readDelivered(n.notification)),
    );
  },
  dismissNotificationAsync: removeDisplayed,
  async getLastNotificationResponseAsync() {
    const initial = await notifee.getInitialNotification();
    if (!initial?.notification.data?.medcareContent) return null;
    return {
      notification: await readDelivered(initial.notification),
      actionIdentifier: initial.pressAction.id,
    };
  },
  async clearLastNotificationResponseAsync() {},
  addNotificationReceivedListener(cb: (n: Delivered) => void) {
    incoming.add(cb);
    void replay().catch(console.warn);
    return {
      remove() {
        incoming.delete(cb);
      },
    };
  },
  addNotificationResponseReceivedListener(
    cb: (r: { notification: Delivered; actionIdentifier: string }) => void,
  ) {
    responses.add(cb);
    return {
      remove() {
        responses.delete(cb);
      },
    };
  },
};
