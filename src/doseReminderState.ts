import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Medication } from './types';

const prefix = '@medcare/dose-limit/';
export type DoseReminderState = {
  userId: string;
  medicationId: number;
  date: string;
  time: string;
  count: number;
  limit: number;
  interval: number;
  manual: boolean;
  deadline: number;
  stopped: boolean;
  synced: boolean;
};
const key = (user: string, id: number, date: string) => `${prefix}${user}/${id}/${date}`;
export async function readDoseReminder(
  user: string,
  id: number,
  date: string,
): Promise<DoseReminderState | null> {
  const raw = await AsyncStorage.getItem(key(user, id, date));
  return raw ? JSON.parse(raw) : null;
}
export async function saveDoseReminder(state: DoseReminderState) {
  await AsyncStorage.setItem(
    key(state.userId, state.medicationId, state.date),
    JSON.stringify(state),
  );
}
export async function clearDoseReminderStates() {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}
export async function cancelReminderDeadlines(medicationId?: number) {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
  for (const storageKey of keys) {
    const raw = await AsyncStorage.getItem(storageKey);
    if (!raw) continue;
    const state = JSON.parse(raw) as DoseReminderState;
    if (medicationId === undefined || state.medicationId === medicationId)
      await saveDoseReminder({ ...state, deadline: 0, synced: true });
  }
}
export async function expiredDoseReminders(user: string) {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(`${prefix}${user}/`));
  const states = await Promise.all(
    keys.map(async (k) => JSON.parse((await AsyncStorage.getItem(k))!) as DoseReminderState),
  );
  return states.filter((s) => !s.synced && s.deadline > 0 && s.deadline <= Date.now());
}
export function nextSnoozeState(
  previous: DoseReminderState | null,
  userId: string,
  medication: Medication,
  date: string,
  limit: number,
  interval: number,
  now = Date.now(),
): DoseReminderState {
  if (previous && !previous.manual) {
    const elapsed = Math.floor(
      (now - new Date(`${date}T${previous.time}:00`).getTime()) / (previous.interval * 60000),
    );
    previous = { ...previous, count: Math.max(previous.count, Math.min(previous.limit, elapsed)) };
  }
  if (previous?.stopped || (previous && previous.count >= previous.limit))
    throw new Error(
      'O limite de avisos adicionais desta dose foi atingido. Registre a dose; se o prazo já terminou, corrija o registro no Histórico.',
    );
  const count = (previous?.count ?? 0) + 1;
  const maximum = previous?.limit ?? limit;
  return {
    userId,
    medicationId: medication.id,
    date,
    time: medication.time,
    count,
    limit: maximum,
    interval,
    manual: true,
    deadline: count >= maximum ? now + 2 * interval * 60000 : 0,
    stopped: false,
    synced: false,
  };
}
