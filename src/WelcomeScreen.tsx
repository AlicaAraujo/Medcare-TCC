import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { UserPlus, HeartHandshake, LogIn } from 'lucide-react-native';
import { Brand, Button, Icon, styles as s } from './ui';
import { colors as c } from './theme';

export function WelcomeScreen({
  onRegister,
  onLogin,
}: {
  onRegister: () => void;
  onLogin: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.content}>
        <Brand />
        <View style={styles.intro}>
          <View accessible={false} style={styles.symbol}>
            <Icon icon={HeartHandshake} size={88} color={c.success} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            Mais tranquilidade para cuidar de você.
          </Text>
          <Text style={[s.body, styles.description]}>
            Organize seus medicamentos e acompanhe suas doses, um dia de cada vez.
          </Text>
        </View>
        <View style={styles.actions}>
          <Button title="Criar conta" icon={UserPlus} onPress={onRegister} />
          <Button title="Já tenho conta" icon={LogIn} secondary onPress={onLogin} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, padding: 28, justifyContent: 'center' },
  content: { width: '100%', maxWidth: 400, alignSelf: 'center', gap: 40, paddingVertical: 24 },
  intro: { gap: 20, paddingVertical: 16 },
  symbol: { height: 112, justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 30, lineHeight: 38, fontWeight: '700', color: c.text, textAlign: 'center' },
  description: { textAlign: 'center' },
  actions: { gap: 12 },
});
