import type { DoseLog, Medication } from './types';
import { reminderDefaults } from './reminderPreferences';
import type { ReminderEvent } from './reminderEvents';

// A versão web compartilha a interface com o módulo .native, mas não agenda avisos locais.
export const notificationsSupported = false;
export const androidAlarms = false;
export const installationMessage = '';
export async function alarmPermission() {
  return 'unsupported';
}
export async function openAlarmSettings() {}
export async function openFullScreenSettings() {}
export function notificationChannelFallback() {
  return false;
}
export async function notificationPermission() {
  return 'unsupported';
}
export async function repeatCoverage(): Promise<Date | null> {
  return null;
}
export async function scheduleTestNotification(
  _userId: string,
  _preferences = reminderDefaults,
  _seconds = 10,
) {
  throw new Error('As notificações estão disponíveis no aplicativo para celular.');
}
export async function syncNotifications(
  _userId: string,
  _medications: Medication[],
  _preferences = reminderDefaults,
  _logs: DoseLog[] = [],
) {
  return false;
}
export async function clearNotifications() {}
export async function cancelMedication(_id: number) {}
export async function cancelDoseSnoozes(_id: number, _date?: string) {}
export async function finishDoseReminder(_userId: string, _id: number, _date: string) {}
export async function dismissReminder(_identifier: string) {}
export function watchReminders(_userId: string, _onEvent: (event: ReminderEvent) => void) {
  return () => {};
}
export async function scheduleSnooze(
  _userId: string,
  _medication: Medication,
  _preferences = reminderDefaults,
  _date?: string,
) {
  throw new Error('O adiamento de notificações está disponível no aplicativo para celular.');
}
