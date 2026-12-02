import { localDate, validTime } from './domain';
import type { DoseLog, Medication } from './types';

export type ReminderPreferences = {
  enabled: boolean;
  repeat: boolean;
  interval: number;
  limit: number;
  sound: boolean;
  vibration: boolean;
};
export const reminderDefaults: ReminderPreferences = {
  enabled: true,
  repeat: false,
  interval: 10,
  limit: 3,
  sound: true,
  vibration: true,
};
export const repeatIntervals = [5, 10, 15, 30];
export const repeatLimits = [1, 3, 5];

// Valida preferências antigas ou alteradas fora do app antes de agendar avisos.
export function readReminderPreferences(value: unknown): ReminderPreferences {
  const input = value && typeof value === 'object' ? (value as Partial<ReminderPreferences>) : {};
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : true,
    repeat: typeof input.repeat === 'boolean' ? input.repeat : false,
    interval: repeatIntervals.includes(input.interval!) ? input.interval! : 10,
    limit: repeatLimits.includes(input.limit!) ? input.limit! : 3,
    sound: typeof input.sound === 'boolean' ? input.sound : true,
    vibration: typeof input.vibration === 'boolean' ? input.vibration : true,
  };
}

export type RepeatAlert = {
  medicationId: number;
  scheduledDate: string;
  at: number;
  index: number;
};
export function planRepeatAlerts(
  medications: Medication[],
  logs: DoseLog[],
  preferences: ReminderPreferences,
  now = new Date(),
  capacity = 60,
) {
  if (!preferences.enabled || !preferences.repeat) return [];
  const alerts: RepeatAlert[] = [];
  // Avisos diários permanecem recorrentes; repetições têm datas para cancelar só a dose registrada.
  for (let day = -1; day < 7; day++) {
    const date = new Date(now);
    date.setDate(date.getDate() + day);
    const scheduledDate = localDate(date);
    for (const medication of medications) {
      if (!medication.active || !medication.reminderEnabled || !validTime(medication.time))
        continue;
      if (
        logs.some(
          (log) =>
            log.medicationId === medication.id &&
            log.scheduledDate === scheduledDate &&
            log.status !== 'pending',
        )
      )
        continue;
      const [hour, minute] = medication.time.split(':').map(Number);
      const base = new Date(date);
      base.setHours(hour!, minute!, 0, 0);
      for (let index = 1; index <= preferences.limit; index++) {
        const at = base.getTime() + index * preferences.interval * 60000;
        if (at > now.getTime())
          alerts.push({ medicationId: medication.id, scheduledDate, at, index });
      }
    }
  }
  return alerts.sort((a, b) => a.at - b.at).slice(0, Math.max(0, capacity));
}
