import { expiredDoseReminders, saveDoseReminder } from './doseReminderState';
import { supabase } from './supabase';
import { loadAccount, recordAutomaticMissed } from './repository';

const running = new Map<string, Promise<boolean>>();
const listeners = new Set<(userId: string) => void>();
export function onDoseReminderSynced(listener: (userId: string) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function syncExpiredDoses(userId: string): Promise<boolean> {
  const existing = running.get(userId);
  if (existing) return existing;
  const task = reconcile(userId).finally(() => {
    running.delete(userId);
  });
  running.set(userId, task);
  return task;
}
async function reconcile(userId: string) {
  const pending = await expiredDoseReminders(userId);
  if (!pending.length || !supabase) return false;
  // O encerramento local permanece salvo mesmo se não houver conexão com a conta.
  for (const state of pending) await saveDoseReminder({ ...state, stopped: true });
  const session = await supabase.auth.getSession();
  if (session.data.session?.user.id !== userId) return false;
  const snapshot = await loadAccount(userId);
  let changed = false;
  for (const state of pending) {
    const medication = snapshot.medications.find(
      (m) => m.id === state.medicationId && m.active && m.reminderEnabled && m.time === state.time,
    );
    const prefs = session.data.session.user.user_metadata?.reminder_preferences;
    const recorded = snapshot.logs.some(
      (log) =>
        log.medicationId === state.medicationId &&
        log.scheduledDate === state.date &&
        log.status !== 'pending',
    );
    if (
      prefs?.enabled !== false &&
      (state.manual || prefs?.repeat !== false) &&
      medication &&
      !recorded
    ) {
      await recordAutomaticMissed(userId, medication, state.date);
      changed = true;
    }
    // Uma tentativa anterior pode ter gravado no servidor e falhado ao salvar
    // a confirmação local. Nesse caso a tela também precisa receber os dados.
    if (recorded) changed = true;
    await saveDoseReminder({ ...state, stopped: true, synced: true });
  }
  // O alarme pode gravar antes da próxima consulta da tela. Avise todas as
  // interfaces abertas, mesmo quando a próxima sincronização não tiver trabalho.
  if (changed) for (const listener of listeners) listener(userId);
  return changed;
}
