import { Linking, NativeModules, Platform } from 'react-native';
import type * as ExpoNotifications from 'expo-notifications';

export const androidAlarms = Platform.OS === 'android';
export const alarmAvailable = !androidAlarms || !!NativeModules.NotifeeApiModule;
export const installationMessage =
  'Os alarmes precisam do MedCare instalado. O Expo Go não inclui esse recurso. Instale o APK do projeto para testar.';

// Não carrega módulos nativos ausentes no Expo Go nem o agendador Expo no Android.
const unavailable = () => {
  throw new Error(installationMessage);
};
const missing = {
  setNotificationHandler() {},
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DAILY: 'daily', DATE: 'date', TIME_INTERVAL: 'timeInterval' },
  getPermissionsAsync: async () => ({ granted: false, canAskAgain: false }),
  getAllScheduledNotificationsAsync: async () => [],
  getPresentedNotificationsAsync: async () => [],
  getLastNotificationResponseAsync: async () => null,
  cancelAllScheduledNotificationsAsync: async () => {},
  dismissNotificationAsync: async () => {},
  clearLastNotificationResponseAsync: async () => {},
  addNotificationReceivedListener: () => ({ remove() {} }),
  addNotificationResponseReceivedListener: () => ({ remove() {} }),
  setNotificationCategoryAsync: unavailable,
  setNotificationChannelAsync: unavailable,
  requestPermissionsAsync: unavailable,
  scheduleNotificationAsync: unavailable,
};
export const notificationDriver = (
  androidAlarms
    ? alarmAvailable
      ? require('./androidAlarms').androidNotifications
      : missing
    : require('expo-notifications')
) as typeof ExpoNotifications;

export async function alarmPermission() {
  if (!alarmAvailable) return 'unavailable';
  if (!androidAlarms) return 'unsupported';
  return require('./androidAlarms').alarmPermission() as Promise<string>;
}
export async function openAlarmSettings() {
  if (!alarmAvailable) throw new Error(installationMessage);
  if (androidAlarms) await require('./androidAlarms').openAlarmSettings();
}
export async function openFullScreenSettings() {
  if (!alarmAvailable) throw new Error(installationMessage);
  if (androidAlarms && Number(Platform.Version) >= 34)
    await Linking.sendIntent('android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT');
  else await Linking.openSettings();
}
