import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Medication } from './types';
import { localDate, validTime } from './domain';

export const notificationsSupported = true;
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});
export async function notificationPermission() {
  const permission = await Notifications.getPermissionsAsync();
  return permission.granted ? 'granted' : permission.canAskAgain ? 'undetermined' : 'denied';
}
async function requestPermission() {
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('medicamentos', {
    name: 'Lembretes de medicamentos', importance: Notifications.AndroidImportance.HIGH,
    sound: 'default', vibrationPattern: [0, 250, 250, 250],
  });
  const permission = await Notifications.getPermissionsAsync();
  if (permission.granted) return true;
  if (!permission.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}
export async function clearNotifications() {
  await Notifications.cancelAllScheduledNotificationsAsync();
}
export async function cancelMedication(id: number) {
  for (const notification of await Notifications.getAllScheduledNotificationsAsync()) {
    if (notification.content.data?.medicationId === id) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  }
}
export async function cancelDoseSnoozes(id: number) {
  for (const notification of await Notifications.getAllScheduledNotificationsAsync()) {
    if (notification.content.data?.medicationId === id && notification.content.data?.snoozed) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  }
}
export async function syncNotifications(userId: string, medications: Medication[]) {
  const desired = medications.filter(m => m.active && m.reminderEnabled);
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  for (const notification of existing) {
    const data = notification.content.data ?? {};
    if (data.userId === userId && data.test === true) continue;
    const medication = desired.find(m => m.id === data.medicationId);
    if (data.userId !== userId || !medication || (!data.snoozed && data.time !== medication.time)) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  }
  if (!desired.length) return true;
  if (!await requestPermission()) return false;
  for (const medication of desired) {
    if (existing.some(n => n.content.data?.userId === userId && n.content.data?.medicationId === medication.id &&
      n.content.data?.time === medication.time && !n.content.data?.snoozed)) continue;
    if (!validTime(medication.time)) continue;
    const [hour, minute] = medication.time.split(':').map(Number);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Hora da medicação', body: 'Abra o MedCare para consultar sua dose.',
        sound: 'default', data: { userId, medicationId: medication.id, time: medication.time },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: hour!, minute: minute!, channelId: 'medicamentos' },
    });
  }
  return true;
}
export async function scheduleTestNotification(userId: string) {
  if (!await requestPermission()) throw new Error('Permita as notificações nas configurações do celular.');
  for (const notification of await Notifications.getAllScheduledNotificationsAsync()) {
    if (notification.content.data?.test === true) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Teste do MedCare', body: 'As notificações estão chegando neste aparelho.',
      sound: 'default', data: { userId, test: true },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 10, channelId: 'medicamentos' },
  });
}
export async function scheduleSnooze(userId: string, medication: Medication) {
  if (!await requestPermission()) throw new Error('Permita as notificações nas configurações do celular.');
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  for (const notification of pending) {
    if (notification.content.data?.medicationId === medication.id && notification.content.data?.snoozed) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Lembrete adiado', body: 'Abra o MedCare para consultar sua dose.', sound: 'default',
      data: { userId, medicationId: medication.id, snoozed: true, date: localDate() },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 600, channelId: 'medicamentos' },
  });
}
