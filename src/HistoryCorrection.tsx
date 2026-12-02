import { useState } from 'react';
import { Text, View } from 'react-native';
import { Check, Pencil, X } from 'lucide-react-native';
import { Button, Field, Notice, styles as ui } from './ui';
import { localDate, validTime } from './domain';
import type { DoseLogWithMedication } from './types';

export function HistoryCorrection({
  row,
  onSave,
}: {
  row: DoseLogWithMedication;
  onSave: (id: number, time: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(localDate());
  const [time, setTime] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    const actual = new Date(`${date}T${time}:00`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !validTime(time) ||
      !Number.isFinite(actual.getTime()) ||
      localDate(actual) !== date
    ) {
      setError('Informe uma data válida (AAAA-MM-DD) e um horário válido (HH:MM).');
      return;
    }
    if (
      actual.getTime() <= new Date(`${row.scheduledDate}T${row.time}:00`).getTime() ||
      actual.getTime() > Date.now()
    ) {
      setError(
        'Informe quando tomou a dose: depois do horário previsto e sem usar uma data futura.',
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(row.id, actual.toISOString());
      setOpen(false);
    } catch {
      setError('Não foi possível salvar a correção. Confira sua conexão e tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  if (!open)
    return (
      <Button
        title="Tomei depois do horário"
        icon={Pencil}
        secondary
        onPress={() => setOpen(true)}
      />
    );
  return (
    <View style={{ gap: 12 }}>
      <Text style={ui.body}>
        Informe o momento em que realmente tomou esta dose. Os dados originais do medicamento serão
        preservados.
      </Text>
      <Field
        label="Data em que tomou (AAAA-MM-DD)"
        value={date}
        onChangeText={setDate}
        editable={!busy}
        error={error ? 'Confira a data e o horário.' : undefined}
      />
      <Field
        label="Horário em que tomou (HH:MM)"
        value={time}
        onChangeText={setTime}
        editable={!busy}
        placeholder="HH:MM"
        error={error ? 'Confira a data e o horário.' : undefined}
      />
      {!!error && <Notice text={error} error />}
      <Button
        title="Confirmar: tomei fora do horário"
        icon={Check}
        disabled={busy}
        onPress={() => void save()}
      />
      <Button title="Cancelar" icon={X} secondary disabled={busy} onPress={() => setOpen(false)} />
    </View>
  );
}
