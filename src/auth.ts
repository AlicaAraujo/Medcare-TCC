import { useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase, authRedirect } from './supabase';
import { authLinkError, authLinkParams } from './authLinks';

import { authError } from './authFeedback';
export { authError } from './authFeedback';

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(!!supabase);
  const [initialLink] = useState(() =>
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? authLinkParams(window.location.href)
      : null,
  );
  const [recovery, setRecovery] = useState(
    initialLink?.get('type') === 'recovery' &&
      !!initialLink.get('access_token') &&
      !authLinkError(initialLink),
  );
  const [error, setError] = useState(authLinkError(initialLink));

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let mounted = true;
    // Uma leitura inicial atrasada não deve sobrescrever uma sessão recebida por evento ou link.
    let sessionRevision = 0;
    let pendingLink = false;
    const { data } = client.auth.onAuthStateChange((event, next) => {
      if (!mounted) return;
      sessionRevision++;
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') setRecovery(false);
      setSession(next);
      if (!pendingLink) setLoading(false);
    });
    const initialRevision = sessionRevision;
    client.auth
      .getSession()
      .then(({ data: current, error: failure }) => {
        if (!mounted || sessionRevision !== initialRevision) return;
        if (failure) setError(authError(failure));
        if (!current.session) setRecovery(false);
        setSession(current.session);
        setLoading(false);
      })
      .catch((failure) => {
        if (mounted && sessionRevision === initialRevision) {
          setError(authError(failure));
          setRecovery(false);
          setLoading(false);
        }
      });

    const handleLink = async (url: string | null | undefined) => {
      if (!url || !mounted) return;
      const params = authLinkParams(url, true, authRedirect());
      if (!params) return;
      sessionRevision++;
      const linkError = authLinkError(params);
      if (linkError) {
        setError(linkError);
        setRecovery(false);
        setLoading(false);
        return;
      }
      try {
        const token = params.get('access_token');
        const refresh = params.get('refresh_token');
        if (token && refresh) {
          pendingLink = true;
          setLoading(true);
          setRecovery(params.get('type') === 'recovery');
          const { error: failure } = await client.auth.setSession({
            access_token: token,
            refresh_token: refresh,
          });
          if (failure) throw failure;
        } else {
          setRecovery(false);
          setError('Este link não está completo. Solicite um novo e-mail.');
        }
      } catch (failure) {
        if (mounted) {
          setError(authError(failure));
          setRecovery(false);
        }
      } finally {
        pendingLink = false;
        if (mounted) setLoading(false);
      }
    };
    const linkSubscription =
      Platform.OS !== 'web'
        ? Linking.addEventListener('url', ({ url }) => {
            void handleLink(url);
          })
        : null;
    if (Platform.OS !== 'web')
      void Linking.getInitialURL()
        .then(handleLink)
        .catch(() => {
          if (mounted)
            setError('Não foi possível abrir o link. Abra novamente pelo e-mail recebido.');
        });
    const syncRefresh = (state: string | null | undefined) => {
      if (state === 'active') void client.auth.startAutoRefresh();
      else void client.auth.stopAutoRefresh();
    };
    // No navegador o SDK já acompanha a visibilidade. No celular, acompanha o AppState.
    const appSubscription =
      Platform.OS !== 'web' ? AppState.addEventListener('change', syncRefresh) : null;
    if (Platform.OS !== 'web') syncRefresh(AppState.currentState);
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
      linkSubscription?.remove();
      appSubscription?.remove();
    };
  }, []);
  return {
    session,
    loading,
    recovery,
    finishRecovery: () => setRecovery(false),
    error,
    dismissError: () => setError(''),
  };
}
