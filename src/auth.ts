import { useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { authLinkError, authLinkParams } from './authLinks';

export function authError(error: unknown) {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? '');
  if (/invalid login credentials/i.test(message)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(message)) return 'Confirme seu e-mail antes de entrar.';
  if (/expired|otp.*invalid|invalid.*otp/i.test(message)) return 'Este link expirou ou não é válido. Solicite um novo e-mail.';
  if (/email address not authorized|email.*not allowed|error sending/i.test(message)) return 'Não foi possível enviar o e-mail. O serviço de envio precisa ser verificado.';
  if (/already registered/i.test(message)) return 'Este e-mail já possui cadastro.';
  if (/rate limit|too many requests|after .*seconds/i.test(message)) return 'Aguarde alguns instantes antes de tentar novamente.';
  if (/network|fetch|offline/i.test(message)) return 'Não foi possível conectar. Verifique sua internet e tente novamente.';
  if (/password/i.test(message)) return 'A senha não atende aos requisitos. Use ao menos 8 caracteres.';
  return 'Não foi possível concluir a solicitação. Tente novamente.';
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(!!supabase);
  const [initialLink] = useState(() => Platform.OS === 'web' && typeof window !== 'undefined'
    ? authLinkParams(window.location.href) : null);
  const [recovery, setRecovery] = useState(
    initialLink?.get('type') === 'recovery' && !!initialLink.get('access_token') && !authLinkError(initialLink),
  );
  const [error, setError] = useState(authLinkError(initialLink));

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let mounted = true;
    const { data } = client.auth.onAuthStateChange((event, next) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') setRecovery(false);
      setSession(next);
      setLoading(false);
    });
    client.auth.getSession().then(({ data: current, error: failure }) => {
      if (!mounted) return;
      if (failure) setError(authError(failure));
      if (!current.session) setRecovery(false);
      setSession(current.session);
      setLoading(false);
    }).catch(failure => {
      if (mounted) { setError(authError(failure)); setRecovery(false); setLoading(false); }
    });

    const handleLink = async (url: string | null) => {
      if (!url || !mounted) return;
      const params = authLinkParams(url, true);
      if (!params) return;
      const linkError = authLinkError(params);
      if (linkError) { setError(linkError); setRecovery(false); return; }
      try {
        const token = params.get('access_token');
        const refresh = params.get('refresh_token');
        if (token && refresh) {
          setRecovery(params.get('type') === 'recovery');
          const { error: failure } = await client.auth.setSession({ access_token: token, refresh_token: refresh });
          if (failure) throw failure;
        } else {
          setError('Este link não está completo. Solicite um novo e-mail.');
        }
      } catch (failure) { if (mounted) { setError(authError(failure)); setRecovery(false); } }
    };
    const linkSubscription = Platform.OS !== 'web'
      ? Linking.addEventListener('url', ({ url }) => { void handleLink(url); }) : null;
    if (Platform.OS !== 'web') void Linking.getInitialURL().then(handleLink);
    const appSubscription = AppState.addEventListener('change', state => {
      if (state === 'active') client.auth.startAutoRefresh();
      else client.auth.stopAutoRefresh();
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
      linkSubscription?.remove();
      appSubscription.remove();
    };
  }, []);
  return { session, loading, recovery, finishRecovery: () => setRecovery(false), error, dismissError: () => setError('') };
}
