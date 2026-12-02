import { localDate } from './domain';

export const reminderCategory = 'MEDCARE_DOSE_V2';
export const reminderActions = {
  taken: 'DOSE_TAKEN',
  missed: 'DOSE_MISSED',
  snooze: 'DOSE_SNOOZE',
};
export type ReminderAction = keyof typeof reminderActions;
export type ReminderEvent = {
  identifier: string;
  userId: string;
  medicationId: number | null;
  scheduledDate: string;
  action: ReminderAction | 'open';
  test: boolean;
};

// Usa a data da entrega, não a data em que um aviso antigo foi aberto.
export function reminderEvent(
  identifier: string,
  data: Record<string, unknown>,
  deliveredAt: number,
  actionIdentifier?: string,
): ReminderEvent | null {
  if (typeof data.userId !== 'string' || !data.userId) return null;
  const test = data.test === true;
  if (!test && (!Number.isSafeInteger(data.medicationId) || Number(data.medicationId) <= 0))
    return null;
  const delivered = new Date(deliveredAt);
  if (!Number.isFinite(delivered.getTime())) return null;
  const scheduledDate = typeof data.date === 'string' ? data.date : localDate(delivered);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) return null;
  const parsed = new Date(scheduledDate + 'T12:00:00');
  if (!Number.isFinite(parsed.getTime()) || localDate(parsed) !== scheduledDate) return null;
  const action =
    (Object.keys(reminderActions) as ReminderAction[]).find(
      (key) => reminderActions[key] === actionIdentifier,
    ) ?? 'open';
  return {
    identifier,
    userId: data.userId,
    medicationId: test ? null : Number(data.medicationId),
    scheduledDate,
    action,
    test,
  };
}
