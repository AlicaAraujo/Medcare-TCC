import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Bell, Repeat2, Volume2, Vibrate } from 'lucide-react-native';
import { Icon, Toggle, styles as ui } from './ui';
import { colors as c } from './theme';
import { repeatIntervals, repeatLimits, type ReminderPreferences } from './reminderPreferences';

type Props = {
  value: ReminderPreferences;
  disabled: boolean;
  onChange: (value: ReminderPreferences) => void;
};
export function ReminderControls({ value, disabled, onChange }: Props) {
  return (
    <View style={{ gap: 14 }}>
      <View style={s.card}>
        <View style={ui.row}>
          <Icon icon={Bell} />
          <View style={ui.grow}>
            <Text style={ui.subtitle}>Lembretes gerais</Text>
            <Text style={ui.body}>Pause os avisos sem alterar seus medicamentos.</Text>
          </View>
          <Toggle
            label="Lembretes gerais"
            value={value.enabled}
            disabled={disabled}
            onValueChange={(enabled) => onChange({ ...value, enabled })}
          />
        </View>
        {!value.enabled && (
          <Text style={ui.caption}>Avisos pausados. Seus horários continuam salvos.</Text>
        )}
      </View>
      <View style={s.card}>
        <View style={ui.row}>
          <Icon icon={Repeat2} />
          <View style={ui.grow}>
            <Text style={ui.subtitle}>Repetir alerta</Text>
            <Text style={ui.body}>Receba outro aviso enquanto a dose estiver sem registro.</Text>
          </View>
          <Toggle
            label="Repetir alerta"
            value={value.repeat}
            disabled={disabled}
            onValueChange={(repeat) => onChange({ ...value, repeat })}
          />
        </View>
        {
          <View style={s.options}>
            <Choices
              label="Intervalo entre avisos e adiamentos"
              values={repeatIntervals}
              selected={value.interval}
              suffix="min"
              disabled={disabled}
              onSelect={(interval) => onChange({ ...value, interval })}
            />
            <Choices
              label="Limite de avisos extras por dose"
              values={repeatLimits}
              selected={value.limit}
              suffix="vezes"
              disabled={disabled}
              onSelect={(limit) => onChange({ ...value, limit })}
            />
            <Text style={ui.caption}>
              Você pode receber até {value.limit} avisos extras por dose, somando repetições e
              adiamentos. Após o último aviso, você tem mais {value.interval} minutos para registrar
              a dose. Sem confirmação, ela será marcada como não tomada. Você poderá corrigir esse
              registro no Histórico. Registrar a dose encerra os avisos dela neste aparelho.
            </Text>
          </View>
        }
      </View>
    </View>
  );
}
export function SoundControls({ value, disabled, onChange }: Props) {
  return (
    <View style={s.card}>
      <View style={ui.row}>
        <Icon icon={Volume2} />
        <View style={ui.grow}>
          <Text style={ui.subtitle}>Som dos lembretes</Text>
          <Text style={ui.body}>Use o som padrão de notificação.</Text>
        </View>
        <Toggle
          label="Som dos lembretes"
          value={value.sound}
          disabled={disabled}
          onValueChange={(sound) => onChange({ ...value, sound })}
        />
      </View>
      <View style={ui.row}>
        <Icon icon={Vibrate} />
        <View style={ui.grow}>
          <Text style={ui.subtitle}>Vibração</Text>
          <Text style={ui.body}>Vibre ao receber um lembrete no Android.</Text>
        </View>
        <Toggle
          label="Vibração"
          value={value.vibration}
          disabled={disabled || Platform.OS === 'ios'}
          onValueChange={(vibration) => onChange({ ...value, vibration })}
        />
      </View>
      <Text style={ui.caption}>
        O modo silencioso e as configurações do celular também controlam som e vibração. No iPhone,
        ajuste a vibração nas configurações do sistema.
      </Text>
    </View>
  );
}
function Choices({
  label,
  values,
  selected,
  suffix,
  disabled,
  onSelect,
}: {
  label: string;
  values: number[];
  selected: number;
  suffix: string;
  disabled: boolean;
  onSelect: (value: number) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={ui.label}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={s.choices}>
        {values.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityLabel={`${label} ${value} ${suffix}`}
            accessibilityState={{ checked: selected === value, disabled }}
            aria-checked={selected === value}
            disabled={disabled}
            onPress={() => onSelect(value)}
            style={[
              s.choice,
              selected === value && { backgroundColor: c.primary },
              disabled && { opacity: 0.55 },
            ]}
          >
            <Text style={[ui.label, { color: selected === value ? 'white' : c.primary }]}>
              {value} {suffix === 'repetições' ? (value === 1 ? 'vez' : 'vezes') : suffix}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    padding: 16,
    gap: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  options: { backgroundColor: c.primaryLight, padding: 12, borderRadius: 12, gap: 16 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 22,
    backgroundColor: c.surface,
  },
});
