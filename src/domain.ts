import type { Medication } from './types';

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function startDate(days: number, now = new Date()) {
  const date = new Date(now);
  date.setDate(date.getDate() - days + 1);
  return localDate(date);
}

export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export type MedicationDraft = Omit<Medication, 'id'> & { id?: number };

export function validateMedication(value: MedicationDraft) {
  if (!value.name.trim() || !value.dosage.trim() || !value.quantity.trim()) {
    return 'Preencha nome, dosagem e quantidade por dose.';
  }
  if (!validTime(value.time)) return 'Informe um horário válido, entre 00:00 e 23:59.';
  return null;
}
