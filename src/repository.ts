import { supabase } from './supabase';
import {
  DuplicateMedicationError,
  doseIsDue,
  EarlyDoseError,
  startDate,
  validTime,
  validateMedication,
  type MedicationDraft,
} from './domain';
import type { DoseLogWithMedication, Medication } from './types';

export type Snapshot = { medications: Medication[]; logs: DoseLogWithMedication[] };
type MedicationRow = {
  id: number;
  name: string;
  dosage: string;
  quantity: string;
  time: string;
  frequency: string;
  notes: string;
  reminder_enabled: boolean;
  is_active: boolean;
};
function client() {
  if (!supabase) throw new Error('Serviço de autenticação indisponível.');
  return supabase;
}
const mapMedication = (row: MedicationRow): Medication => ({
  id: row.id,
  name: row.name,
  dosage: row.dosage,
  quantity: row.quantity,
  time: row.time.slice(0, 5),
  frequency: row.frequency,
  notes: row.notes,
  reminderEnabled: row.reminder_enabled,
  active: row.is_active,
});
export async function loadAccount(userId: string): Promise<Snapshot> {
  const [medications, logs] = await Promise.all([
    client().from('medications').select('*').eq('user_id', userId).order('time'),
    client()
      .from('dose_logs')
      .select('*')
      .eq('user_id', userId)
      .gte('scheduled_date', startDate(30))
      .order('scheduled_date', { ascending: false }),
  ]);
  if (medications.error) throw medications.error;
  if (logs.error) throw logs.error;
  const mapped = (medications.data as MedicationRow[]).map(mapMedication);
  return {
    medications: mapped,
    logs: logs.data.map((row) => {
      // Preserva os dados da dose registrada mesmo após editar ou arquivar o medicamento.
      const medication = mapped.find((m) => m.id === row.medication_id);
      return {
        id: row.id,
        medicationId: row.medication_id,
        scheduledDate: row.scheduled_date,
        status: row.status,
        confirmedAt: row.confirmed_at,
        autoMissed: row.auto_missed === true,
        takenLateAt: row.taken_late_at,
        correctedAt: row.corrected_at,
        medicationName: row.medication_name ?? medication?.name ?? 'Medicamento arquivado',
        dosage: row.dosage ?? medication?.dosage ?? '',
        quantity: row.quantity ?? medication?.quantity ?? '',
        time: (row.scheduled_time ?? medication?.time ?? '').slice(0, 5),
      };
    }),
  };
}
export async function saveMedication(userId: string, medication: MedicationDraft) {
  const invalid = validateMedication(medication);
  if (invalid) throw new Error(invalid);
  const row = {
    user_id: userId,
    name: medication.name.trim(),
    dosage: medication.dosage.trim(),
    quantity: medication.quantity.trim(),
    time: medication.time,
    frequency: 'Todos os dias',
    notes: medication.notes.trim(),
    reminder_enabled: medication.reminderEnabled,
    is_active: true,
    updated_at: new Date().toISOString(),
  };
  const query = medication.id
    ? client().from('medications').update(row).eq('id', medication.id).eq('user_id', userId)
    : client().from('medications').insert(row);
  const { data, error } = await query.select().single();
  if (error?.code === '23505') throw new DuplicateMedicationError();
  if (error) throw error;
  return mapMedication(data);
}
export async function archiveMedication(userId: string, id: number) {
  // A remoção da rotina é lógica: o histórico continua vinculado ao cadastro original.
  const { error } = await client()
    .from('medications')
    .update({
      is_active: false,
      reminder_enabled: false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .single();
  if (error) throw error;
}
export async function recordDose(
  userId: string,
  medication: Medication,
  date: string,
  status: 'taken' | 'missed',
  automatic = false,
) {
  if (!doseIsDue(date, medication.time)) throw new EarlyDoseError(medication.time);
  const { error } = await client().from('dose_logs').insert({
    user_id: userId,
    medication_id: medication.id,
    scheduled_date: date,
    status,
    auto_missed: automatic,
    confirmed_at: new Date().toISOString(),
    medication_name: medication.name,
    dosage: medication.dosage,
    quantity: medication.quantity,
    scheduled_time: medication.time,
  });
  if (error?.code === '23505') return false;
  if (error) throw error;
  return true;
}
export async function recordAutomaticMissed(userId: string, medication: Medication, date: string) {
  return recordDose(userId, medication, date, 'missed', true);
}
export async function correctMissedDose(id: number, takenAt: string) {
  const { error } = await client().rpc('correct_missed_dose', {
    p_id: id,
    p_taken_at: takenAt,
    p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  if (error) throw error;
}
export async function setReminder(userId: string, id: number, enabled: boolean) {
  const { error } = await client()
    .from('medications')
    .update({
      reminder_enabled: enabled,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .single();
  if (error) throw error;
}

export async function updateReminder(userId: string, id: number, time: string, enabled: boolean) {
  if (!validTime(time)) throw new Error('Informe um horário válido, entre 00:00 e 23:59.');
  const { error } = await client()
    .from('medications')
    .update({
      time,
      reminder_enabled: enabled,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', userId)
    .eq('is_active', true)
    .select('id')
    .single();
  if (error?.code === '23505') throw new DuplicateMedicationError();
  if (error) throw error;
}
