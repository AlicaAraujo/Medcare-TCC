import { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { ChevronLeft, KeyRound, LogIn, Mail, UserPlus } from 'lucide-react-native';
import { supabase, authRedirect } from './supabase';
import { authError, isRepeatedSignup } from './authFeedback';
import { colors as c } from './theme';
import { validEmail } from './domain';
import { WelcomeScreen } from './WelcomeScreen';
import {
  Brand,
  Button,
  Dialog,
  Field,
  Icon,
  Notice,
  Transition,
  styles as s,
  type DialogState,
} from './ui';

export function AuthScreen({
  recovery = false,
  finishRecovery,
}: {
  recovery?: boolean;
  finishRecovery: () => void;
}) {
  const [mode, setMode] = useState<'welcome' | 'login' | 'register' | 'forgot' | 'resend'>(
    'welcome',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const emailOnly = !recovery && (mode === 'forgot' || mode === 'resend');
  const changeMode = (next: typeof mode) => {
    // Não mantém senhas preenchidas ao alternar entre login e cadastro.
    setMode(next);
    setError('');
    setPassword('');
    setConfirm('');
  };
  useEffect(() => {
    if (__DEV__ && mode === 'forgot' && !recovery) {
      // Diagnóstico local: nunca registrar o link recebido, que contém credenciais.
      console.info(`[MedCare: recuperação] Plataforma: ${Platform.OS}; retorno: ${authRedirect()}`);
    }
  }, [mode, recovery]);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy || recovery) return true;
      if (mode === 'welcome') return false;
      changeMode(mode === 'forgot' || mode === 'resend' ? 'login' : 'welcome');
      return true;
    });
    return () => listener.remove();
  }, [mode, busy, recovery]);
  const submit = async () => {
    if (locked.current) return;
    setError('');
    if (!recovery && !validEmail(email)) {
      setError('Informe um e-mail válido.');
      return;
    }
    if (!emailOnly && !password) {
      setError('Informe sua senha.');
      return;
    }
    if ((recovery || mode === 'register') && password.length < 8) {
      setError('Use uma senha com pelo menos 8 caracteres.');
      return;
    }
    if ((recovery || mode === 'register') && password !== confirm) {
      setError('As senhas precisam ser iguais.');
      return;
    }
    if (mode === 'register' && !recovery && !name.trim()) {
      setError('Informe seu nome.');
      return;
    }
    if (!supabase) {
      setError('O acesso está temporariamente indisponível. Tente novamente mais tarde.');
      return;
    }
    locked.current = true;
    setBusy(true);
    try {
      if (recovery) {
        const { error: failure } = await supabase.auth.updateUser({ password });
        if (failure) throw failure;
        setDialog({
          title: 'Senha atualizada',
          message: 'Use sua nova senha na próxima vez que entrar.',
          success: true,
          confirmLabel: 'Continuar',
          onConfirm: finishRecovery,
        });
      } else if (mode === 'register') {
        const { data, error: failure } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { full_name: name.trim() }, emailRedirectTo: authRedirect() },
        });
        if (failure) throw failure;
        if (isRepeatedSignup(data)) {
          setError('Este e-mail já possui uma conta. Entre ou use “Esqueci minha senha”.');
          return;
        }
        // A mensagem condicional evita revelar se o e-mail já pertence a outra conta.
        if (!data.session)
          setDialog({
            title: 'Confira seu e-mail',
            message: `Se o endereço ${email.trim()} estiver disponível, você receberá um link para confirmar o cadastro. Confira também o spam.`,
            confirmLabel: 'Voltar para entrar',
            success: true,
            onConfirm: () => changeMode('login'),
          });
      } else if (mode === 'resend') {
        const { error: failure } = await supabase.auth.resend({
          type: 'signup',
          email: email.trim().toLowerCase(),
          options: { emailRedirectTo: authRedirect() },
        });
        if (failure) throw failure;
        setDialog({
          title: 'Confira seu e-mail',
          message:
            'Se houver um cadastro aguardando confirmação, você receberá um novo link. Confira também o spam.',
          success: true,
          confirmLabel: 'Voltar para entrar',
          onConfirm: () => changeMode('login'),
        });
      } else if (mode === 'forgot') {
        const { error: failure } = await supabase.auth.resetPasswordForEmail(
          email.trim().toLowerCase(),
          {
            redirectTo: authRedirect(),
          },
        );
        if (failure) throw failure;
        setDialog({
          title: 'Confira seu e-mail',
          message:
            'Se houver uma conta com esse endereço, enviaremos um link para criar uma nova senha.',
          success: true,
          confirmLabel: 'Voltar para entrar',
          onConfirm: () => changeMode('login'),
        });
      } else {
        const { error: failure } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (failure) throw failure;
      }
    } catch (failure) {
      setError(authError(failure));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const title = recovery
    ? 'Crie uma nova senha'
    : mode === 'register'
      ? 'Comece a cuidar da sua rotina'
      : mode === 'forgot'
        ? 'Recupere seu acesso'
        : mode === 'resend'
          ? 'Confirme seu e-mail'
          : 'Que bom ter você aqui';
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
    >
      <Transition route={recovery ? 'recovery' : mode}>
        {mode === 'welcome' && !recovery ? (
          <WelcomeScreen
            onRegister={() => changeMode('register')}
            onLogin={() => changeMode('login')}
          />
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1, padding: 28, justifyContent: 'center' }}
          >
            <View
              style={{
                width: '100%',
                maxWidth: 400,
                alignSelf: 'center',
                gap: 24,
                paddingVertical: 24,
              }}
            >
              <View style={{ gap: 20 }}>
                {!recovery && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={emailOnly ? 'Voltar para entrar' : 'Voltar ao início'}
                    disabled={busy}
                    onPress={() => changeMode(emailOnly ? 'login' : 'welcome')}
                    style={({ pressed }) => ({
                      alignSelf: 'flex-start',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      minHeight: 44,
                      paddingHorizontal: 12,
                      borderRadius: 22,
                      backgroundColor: c.primaryLight,
                      opacity: busy || pressed ? 0.6 : 1,
                    })}
                  >
                    <Icon icon={ChevronLeft} size={20} />
                    <Text style={[s.label, { color: c.primary }]}>Voltar</Text>
                  </Pressable>
                )}
                <Brand />
              </View>
              <View style={{ gap: 10 }}>
                <Text accessibilityRole="header" style={s.title}>
                  {title}
                </Text>
                <Text style={s.body}>
                  {recovery
                    ? 'Escolha uma senha com pelo menos 8 caracteres.'
                    : mode === 'register'
                      ? 'Crie sua conta para organizar seus medicamentos.'
                      : mode === 'forgot'
                        ? 'Enviaremos um link para o e-mail da sua conta.'
                        : mode === 'resend'
                          ? 'Digite o e-mail do cadastro para receber um novo link de confirmação.'
                          : 'Entre para acompanhar seus medicamentos e suas doses.'}
                </Text>
              </View>
              {!supabase && <Notice text="O serviço de acesso ainda não está disponível." />}
              {!recovery && mode === 'register' && (
                <Field
                  label="Seu nome"
                  value={name}
                  onChangeText={setName}
                  placeholder="Nome completo"
                  autoComplete="name"
                  editable={!busy}
                />
              )}
              {!recovery && (
                <Field
                  label="E-mail"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  placeholder="voce@exemplo.com"
                  editable={!busy}
                />
              )}
              {!emailOnly && (
                <Field
                  label={recovery ? 'Nova senha' : 'Senha'}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={mode === 'login' && !recovery ? 'current-password' : 'new-password'}
                  placeholder={
                    mode === 'login' && !recovery ? 'Sua senha' : 'Pelo menos 8 caracteres'
                  }
                  editable={!busy}
                  onSubmitEditing={() => {
                    if (mode === 'login') void submit();
                  }}
                />
              )}
              {(recovery || mode === 'register') && (
                <Field
                  label="Confirme a senha"
                  value={confirm}
                  onChangeText={setConfirm}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  editable={!busy}
                />
              )}
              {mode === 'login' && !recovery && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => changeMode('forgot')}
                  style={{ alignSelf: 'flex-end', paddingVertical: 6 }}
                >
                  <Text style={[s.label, { color: '#7040CF' }]}>Esqueci minha senha</Text>
                </Pressable>
              )}
              {!!error && <Notice text={error} error />}
              <Button
                busy={busy}
                title={
                  recovery
                    ? 'Salvar nova senha'
                    : mode === 'register'
                      ? 'Criar conta'
                      : mode === 'forgot'
                        ? 'Enviar link'
                        : mode === 'resend'
                          ? 'Reenviar confirmação'
                          : 'Entrar'
                }
                icon={
                  recovery ? KeyRound : mode === 'register' ? UserPlus : emailOnly ? Mail : LogIn
                }
                onPress={submit}
              />
              {!recovery && (
                <Button
                  secondary
                  disabled={busy}
                  title={mode === 'login' ? 'Criar uma conta' : 'Já tenho uma conta'}
                  icon={mode === 'login' ? UserPlus : LogIn}
                  onPress={() => changeMode(mode === 'login' ? 'register' : 'login')}
                />
              )}
              {mode === 'login' && !recovery && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => changeMode('resend')}
                  style={{ alignSelf: 'center', paddingVertical: 10 }}
                >
                  <Text style={[s.label, { color: '#7040CF', textAlign: 'center' }]}>
                    Não recebi a confirmação
                  </Text>
                </Pressable>
              )}
              {recovery && (
                <Button
                  secondary
                  disabled={busy}
                  title="Voltar para entrar"
                  icon={LogIn}
                  onPress={async () => {
                    if (supabase) await supabase.auth.signOut({ scope: 'local' });
                    finishRecovery();
                    changeMode('login');
                  }}
                />
              )}
            </View>
          </ScrollView>
        )}
      </Transition>
      <Dialog value={dialog} close={() => setDialog(null)} />
    </KeyboardAvoidingView>
  );
}
