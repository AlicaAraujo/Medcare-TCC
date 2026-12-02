import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import {
  ArrowLeft,
  Check,
  CircleCheck,
  Eye,
  EyeOff,
  HeartPulse,
  Info,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { colors as c } from './theme';

export function Icon({
  icon: Glyph,
  size = 22,
  color = c.primary,
}: {
  icon: LucideIcon;
  size?: number;
  color?: string;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <Glyph size={size} color={color} strokeWidth={1.8} aria-hidden />
    </View>
  );
}
export function Brand() {
  return (
    <View style={styles.row}>
      <View style={styles.brandMark}>
        <Icon icon={HeartPulse} color="white" size={26} />
      </View>
      <View style={{ flexShrink: 1 }}>
        <Text style={styles.brand}>MedCare</Text>
        <Text style={styles.caption}>Sua rotina, bem cuidada</Text>
      </View>
    </View>
  );
}
export function Button({
  title,
  onPress,
  icon,
  secondary,
  danger,
  tone,
  busy,
  disabled,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  icon?: LucideIcon;
  secondary?: boolean;
  danger?: boolean;
  tone?: 'success' | 'warning';
  busy?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const color = tone ? '#FFFFFF' : danger ? c.danger : secondary ? c.primary : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled || !!busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondary,
        danger && styles.danger,
        tone && { backgroundColor: tone === 'success' ? c.success : c.warning },
        (disabled || busy) && { opacity: 0.55 },
        pressed && { opacity: 0.8 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : icon ? (
        <Icon icon={icon} size={19} color={color} />
      ) : null}
      <Text style={[styles.buttonText, { color }]}>{title}</Text>
    </Pressable>
  );
}
export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  rounded,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  rounded?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <View style={{ position: 'relative' }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={({ pressed }) => [
          styles.iconButton,
          rounded && styles.roundBack,
          (pressed || hovered) && { backgroundColor: c.primaryLight },
        ]}
      >
        <Icon icon={icon} />
      </Pressable>
      {hovered && (
        <View pointerEvents="none" style={styles.tooltip}>
          <Text style={{ color: 'white', fontSize: 12 }}>{label}</Text>
        </View>
      )}
    </View>
  );
}
export function Toggle({
  label,
  value,
  disabled,
  onValueChange,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      aria-checked={value}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [styles.toggleTarget, (pressed || disabled) && { opacity: 0.55 }]}
    >
      <View style={[styles.toggleTrack, value && { backgroundColor: c.primary }]}>
        <View style={[styles.toggleThumb, value && { alignSelf: 'flex-end' }]} />
      </View>
    </Pressable>
  );
}
export function Field({
  label,
  error,
  hint,
  secureTextEntry,
  ...props
}: TextInputProps & { label: string; error?: string; hint?: string }) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputWrap,
          focused && { borderColor: c.primary },
          !!error && { borderColor: c.danger, backgroundColor: c.dangerLight },
        ]}
      >
        <TextInput
          {...props}
          accessibilityLabel={label}
          accessibilityHint={error || hint || props.accessibilityHint}
          placeholderTextColor="#7D8790"
          secureTextEntry={secureTextEntry && !visible}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.input,
            Platform.OS === 'web' && { outlineWidth: 0 },
            props.multiline && { minHeight: 88, textAlignVertical: 'top' },
          ]}
        />
        {secureTextEntry && (
          <IconButton
            icon={visible ? EyeOff : Eye}
            label={visible ? 'Ocultar senha' : 'Mostrar senha'}
            onPress={() => setVisible(!visible)}
          />
        )}
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      {!error && !!hint && <Text style={styles.caption}>{hint}</Text>}
    </View>
  );
}
export function Notice({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <View
      accessibilityRole={error ? 'alert' : undefined}
      style={[styles.notice, error && { backgroundColor: c.dangerLight }]}
    >
      <Icon icon={Info} size={18} color={error ? c.danger : c.muted} />
      <Text style={[styles.body, { flex: 1, color: error ? c.danger : c.muted }]}>{text}</Text>
    </View>
  );
}
export function Page({
  title,
  subtitle,
  onBack,
  children,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.row}>
        {onBack && <IconButton icon={ArrowLeft} label="Voltar" onPress={onBack} rounded />}
        <View style={styles.grow}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {!!subtitle && <Text style={[styles.body, { marginTop: 4 }]}>{subtitle}</Text>}
        </View>
      </View>
      {children}
    </ScrollView>
  );
}
export function Transition({ children, route }: { children: ReactNode; route: string }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const translate = useRef(new Animated.Value(0)).current;
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (alive) setReduced(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      translate.setValue(0);
      return;
    }
    opacity.setValue(0);
    translate.setValue(8);
    const animation = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(translate, {
        toValue: 0,
        duration: 220,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [route, reduced, opacity, translate]);
  return (
    <Animated.View style={{ flex: 1, opacity, transform: [{ translateY: translate }] }}>
      {children}
    </Animated.View>
  );
}
export type DialogState = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  success?: boolean;
  onConfirm?: () => Promise<void> | void;
};
export function Dialog({ value, close }: { value: DialogState | null; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lastValue = useRef(value);
  if (value) lastValue.current = value;
  // Mantém o conteúdo durante a animação de saída, evitando um diálogo vazio.
  const displayed = value ?? lastValue.current;
  useEffect(() => {
    setError('');
    setBusy(false);
  }, [value]);
  const accept = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await value?.onConfirm?.();
      close();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Não foi possível concluir. Tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      visible={!!value}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busy) close();
      }}
    >
      <View style={styles.backdrop}>
        <View
          accessibilityViewIsModal
          role="dialog"
          aria-modal
          accessibilityLabel={displayed?.title}
          style={styles.dialog}
        >
          <View
            style={[
              styles.dialogIcon,
              { backgroundColor: displayed?.danger ? c.dangerLight : c.successLight },
            ]}
          >
            <Icon
              icon={displayed?.danger ? X : displayed?.success ? CircleCheck : Info}
              size={30}
              color={displayed?.danger ? c.danger : c.success}
            />
          </View>
          <Text accessibilityRole="header" style={[styles.title, { textAlign: 'center' }]}>
            {displayed?.title}
          </Text>
          <Text style={[styles.body, { textAlign: 'center' }]}>{displayed?.message}</Text>
          {!!error && <Notice text={error} error />}
          <Button
            title={displayed?.confirmLabel ?? 'Entendi'}
            icon={displayed?.success ? Check : undefined}
            danger={displayed?.danger}
            busy={busy}
            onPress={accept}
          />
          {!!displayed?.cancelLabel && (
            <Button title={displayed.cancelLabel} secondary disabled={busy} onPress={close} />
          )}
        </View>
      </View>
    </Modal>
  );
}
export function Empty({
  icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon icon={icon} size={32} />
      </View>
      <Text style={[styles.subtitle, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[styles.body, { textAlign: 'center', maxWidth: 310 }]}>{body}</Text>
      {action}
    </View>
  );
}
export const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: c.background },
  frame: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: c.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  page: { flexGrow: 1, padding: 24, gap: 22, paddingBottom: 36 },
  title: { fontSize: 25, lineHeight: 32, fontWeight: '700', color: c.text },
  subtitle: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: c.text },
  body: { fontSize: 14, lineHeight: 21, color: c.muted },
  caption: { fontSize: 13, lineHeight: 19, color: c.muted },
  label: { fontSize: 14, fontWeight: '600', color: c.text },
  brand: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: c.text },
  brandMark: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.primary,
  },
  button: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    gap: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.primary,
  },
  secondary: { backgroundColor: c.primaryLight },
  danger: { backgroundColor: c.dangerLight },
  buttonText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    textAlign: 'center',
    flexShrink: 1,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundBack: {
    borderRadius: 22,
    backgroundColor: c.primaryLight,
    borderWidth: 1,
    borderColor: 'rgba(112,64,207,0.18)',
  },
  toggleTarget: { minHeight: 44, justifyContent: 'center', flexShrink: 0 },
  toggleTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    padding: 3,
    backgroundColor: '#C7C2D1',
    justifyContent: 'center',
  },
  toggleThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'white' },
  tooltip: {
    position: 'absolute',
    top: 46,
    right: 0,
    backgroundColor: c.text,
    padding: 7,
    borderRadius: 4,
    zIndex: 100,
    minWidth: 100,
  },
  field: { gap: 8 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 8,
    backgroundColor: c.surface,
  },
  input: { flex: 1, minWidth: 0, minHeight: 50, padding: 13, fontSize: 15, color: c.text },
  error: { fontSize: 13, lineHeight: 19, color: c.danger },
  notice: {
    padding: 14,
    backgroundColor: c.background,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 8,
  },
  backdrop: {
    flex: 1,
    padding: 22,
    backgroundColor: 'rgba(24,30,36,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 8,
    backgroundColor: 'white',
    padding: 24,
    gap: 16,
  },
  dialogIcon: {
    width: 64,
    height: 64,
    alignSelf: 'center',
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 36, gap: 14 },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: c.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
