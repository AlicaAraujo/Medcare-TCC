import type { Medication } from './types';

export const notificationsSupported = false;
export async function notificationPermission() { return 'unsupported'; }
export async function scheduleTestNotification(_userId: string) {
  throw new Error('As notificações estão disponíveis no aplicativo para celular.');
}
export async function syncNotifications(_userId: string, _medications: Medication[]) {
  return false;
}
export async function clearNotifications() {}
export async function cancelMedication(_id: number) {}
export async function cancelDoseSnoozes(_id: number) {}
export async function scheduleSnooze(_userId: string, _medication: Medication) {
  throw new Error('O adiamento de notificações está disponível no aplicativo para celular.');
}
