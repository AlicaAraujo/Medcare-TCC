import { useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BellRing, Check, Clock3, X } from 'lucide-react-native';
import { Button, Icon, Notice, styles as ui } from './ui';
import { colors as c } from './theme';
import { medicationDescription, doseIsDue } from './domain';
import type { Medication } from './types';
import type { ReminderAction, ReminderEvent } from './reminderEvents';

export function ReminderAlarm({
  event,
  medication,
  recorded,
  interval,
  limit,
  canSnooze,
  onAction,
  onClose,
  embedded = false,
}: {
  event: ReminderEvent;
  medication: Medication | null;
  recorded: boolean;
  interval: number;
  limit: number;
  canSnooze: boolean;
  onAction: (action: ReminderAction) => Promise<void>;
  onClose: () => void;
  embedded?: boolean;
}) {
  const [choice, setChoice] = useState<ReminderAction | null>(
    event.action === 'open' ? null : event.action,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const due = event.test || (!!medication && doseIsDue(event.scheduledDate, medication.time));
  const available = event.test || (!!medication?.active && !recorded && due);
  const confirm = async () => {
    if (!choice || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await onAction(choice);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Não foi possível concluir. Tente novamente.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const content = (
    <SafeAreaView style={s.page}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.symbol}>
          <Icon icon={BellRing} size={44} color={c.warning} />
        </View>
        <Text style={ui.title}>{event.test ? 'Teste de lembrete' : 'Hora de cuidar de você'}</Text>
        <Text style={s.time}>{medication?.time ?? 'MedCare'}</Text>
        {!!medication && (
          <>
            <Text style={ui.title}>{medication.name}</Text>
            <Text style={ui.body}>{medicationDescription(medication)}</Text>
          </>
        )}
        <Text style={ui.caption}>Dose de {event.scheduledDate.split('-').reverse().join('/')}</Text>
        {!!medication?.notes && <Notice text={medication.notes} />}
        {event.test && <Notice text="Este é um teste. Nenhuma dose será registrada." />}
        {!event.test && available && (
          <Text style={ui.caption}>
            Até {limit} aviso(s) extra(s), contando repetições e adiamentos. Após o último, você tem{' '}
            {interval} minutos para confirmar; sem confirmação, a dose será marcada como não tomada.
          </Text>
        )}
        {!available ? (
          <Notice
            text={
              !due
                ? `Esta dose só pode ser registrada a partir das ${medication?.time}.`
                : recorded
                  ? 'Esta dose já foi registrada. Confira seu histórico.'
                  : 'Este medicamento não está mais na sua rotina.'
            }
          />
        ) : choice ? (
          <>
            <Text style={ui.body}>
              {choice === 'taken'
                ? 'Confirme que você tomou esta dose.'
                : choice === 'missed'
                  ? 'Confirme que esta dose não foi tomada.'
                  : `Lembrar novamente em ${interval} minutos?`}
            </Text>
            <Button
              title={
                choice === 'taken'
                  ? 'Confirmar: tomei'
                  : choice === 'missed'
                    ? 'Confirmar: não tomei'
                    : `Adiar ${interval} minutos`
              }
              icon={choice === 'taken' ? Check : choice === 'missed' ? X : Clock3}
              tone={choice === 'taken' ? 'success' : choice === 'snooze' ? 'warning' : undefined}
              danger={choice === 'missed'}
              busy={busy}
              disabled={choice === 'snooze' && !canSnooze}
              onPress={() => void confirm()}
            />
            <Button
              title="Voltar às opções"
              secondary
              disabled={busy}
              onPress={() => {
                setChoice(null);
                setError('');
              }}
            />
          </>
        ) : (
          <>
            <Button
              title="Tomei esta dose"
              icon={Check}
              tone="success"
              onPress={() => setChoice('taken')}
            />
            <Button
              title="Não tomei esta dose"
              icon={X}
              danger
              onPress={() => setChoice('missed')}
            />
            <Button
              title={`Lembrar em ${interval} minutos`}
              icon={Clock3}
              tone="warning"
              disabled={!canSnooze}
              onPress={() => setChoice('snooze')}
            />
          </>
        )}
        {!canSnooze && available && (
          <Notice text="Ative os lembretes deste medicamento para adiar o aviso." />
        )}
        {!!error && <Notice text={error} error />}
        <Button title="Fechar" secondary disabled={busy} onPress={onClose} />
      </ScrollView>
    </SafeAreaView>
  );
  return embedded ? (
    content
  ) : (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => {
        if (!busy) onClose();
      }}
    >
      {content}
    </Modal>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: c.surface },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 18,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  symbol: { alignSelf: 'center', padding: 24, borderRadius: 60, backgroundColor: '#FFF3D6' },
  time: { fontSize: 48, fontWeight: '700', color: c.text, textAlign: 'center' },
});
