import type { DoseStatus, Medication } from './types';

export const searchText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
// Esta normalização deve acompanhar a função medcare_key_text do banco.
export const medicationKeyText = (value: string) => searchText(value).replace(/\s+/g, ' ');
export const duplicateMedicationMessage =
  'Este medicamento já está cadastrado com a mesma dosagem e horário. Edite o cadastro existente ou escolha outro horário.';
export class DuplicateMedicationError extends Error {
  constructor() {
    super(duplicateMedicationMessage);
    this.name = 'DuplicateMedicationError';
  }
}
export function isDuplicateMedication(value: MedicationDraft, medications: Medication[]) {
  return medications.some(
    (m) =>
      m.active &&
      m.id !== value.id &&
      m.time === value.time &&
      medicationKeyText(m.name) === medicationKeyText(value.name) &&
      medicationKeyText(m.dosage) === medicationKeyText(value.dosage),
  );
}
export const byTime = (a: Medication, b: Medication) =>
  a.time.localeCompare(b.time) || a.name.localeCompare(b.name, 'pt-BR') || a.id - b.id;

export function nextPendingDose(
  medications: Medication[],
  statusFor: (id: number) => DoseStatus,
  time: string,
) {
  const pending = medications.filter((m) => m.active && statusFor(m.id) === 'pending').sort(byTime);
  // Quando não há horário futuro, mantém visível a primeira dose ainda sem registro.
  return pending.find((m) => m.time >= time) ?? pending[0] ?? null;
}

export function localDate(date = new Date()) {
  // Evita que a conversão para UTC desloque a rotina para o dia anterior ou seguinte.
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function startDate(days: number, now = new Date()) {
  const date = new Date(now);
  date.setDate(date.getDate() - days + 1);
  return localDate(date);
}

export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function doseIsDue(date: string, time: string, now = new Date()) {
  if (!validTime(time)) return false;
  const today = localDate(now);
  return (
    date < today ||
    (date === today &&
      time <=
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`)
  );
}
export class EarlyDoseError extends Error {
  constructor(time: string) {
    super(`Esta dose só pode ser registrada a partir das ${time}.`);
  }
}
export function quantityText(amount: string, unit: string, other: string) {
  if (!/^\d+(?:[.,]\d+)?$/.test(amount) || Number(amount.replace(',', '.')) <= 0) return '';
  const label = unit === 'outro' ? other.trim() : unit;
  if (!label) return '';
  const plural = Number(amount.replace(',', '.')) !== 1 && unit !== 'outro' ? 's' : '';
  return `${amount.replace('.', ',')} ${label}${plural}`;
}
export type MedicationDraft = Omit<Medication, 'id'> & { id?: number };

export function formatTimeInput(value: string) {
  // Aceita também horários colados com uma hora de um dígito, como 8:30.
  const singleHour = value.trim().match(/^(\d):(\d{1,2})$/);
  if (singleHour) return `0${singleHour[1]}:${singleHour[2]}`;
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

export function medicationErrors(value: MedicationDraft) {
  const errors: Partial<Record<'name' | 'quantity' | 'time', string>> = {};
  if (!value.name.trim()) errors.name = 'Informe o nome do medicamento.';
  if (!value.quantity.trim())
    errors.quantity = 'Informe uma quantidade maior que zero e selecione a unidade da dose.';
  if (!value.time.trim()) errors.time = 'Informe o horário da dose.';
  else if (!validTime(value.time)) errors.time = 'Informe um horário válido, entre 00:00 e 23:59.';
  return errors;
}

export function validateMedication(value: MedicationDraft) {
  return Object.values(medicationErrors(value))[0] ?? null;
}

export const medicationDescription = (value: { dosage: string; quantity: string }) =>
  `${value.dosage.trim() || 'Dosagem não informada'} · ${value.quantity}`;
