import { useState } from 'react';
import { View, Text } from 'react-native';
import { Check } from 'lucide-react-native';
import { Button, Field, styles } from './ui';
import { quantityText } from './domain';

export function QuantityField({
  value,
  onChange,
  error,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled: boolean;
}) {
  const initial = value.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  const initialLabel = initial?.[2] ?? value;
  const initialUnit = /^comprimidos?$/i.test(initialLabel)
    ? 'comprimido'
    : /^cápsulas?$/i.test(initialLabel)
      ? 'cápsula'
      : initialLabel
        ? 'outro'
        : '';
  const [amount, setAmount] = useState(initial?.[1] ?? '');
  const [unit, setUnit] = useState(initialUnit);
  const [other, setOther] = useState(initialUnit === 'outro' ? initialLabel : '');
  return (
    <View style={{ gap: 12 }}>
      <Field
        label="Quantidade por dose"
        value={amount}
        error={error}
        placeholder="Ex.: 1 ou 0,5"
        keyboardType="decimal-pad"
        editable={!disabled}
        onChangeText={(text) => {
          setAmount(text);
          onChange(quantityText(text, unit, other));
        }}
      />
      <Text style={styles.label}>Unidade da dose</Text>
      <View style={{ gap: 8 }}>
        {['comprimido', 'cápsula', 'outro'].map((option) => (
          <Button
            key={option}
            title={
              option === 'comprimido' ? 'Comprimido' : option === 'cápsula' ? 'Cápsula' : 'Outro'
            }
            icon={unit === option ? Check : undefined}
            secondary={unit !== option}
            disabled={disabled}
            onPress={() => {
              setUnit(option);
              onChange(quantityText(amount, option, other));
            }}
          />
        ))}
      </View>
      {unit === 'outro' && (
        <Field
          label="Qual unidade?"
          placeholder="Ex.: mL, gotas, sachês"
          value={other}
          error={error && !other.trim() ? 'Informe a unidade da dose.' : undefined}
          editable={!disabled}
          onChangeText={(text) => {
            setOther(text);
            onChange(quantityText(amount, unit, text));
          }}
        />
      )}
    </View>
  );
}
