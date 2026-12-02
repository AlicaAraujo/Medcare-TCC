export function authLinkParams(
  url: string,
  native = false,
  nativeRedirect = 'medcare://auth',
): URLSearchParams | null {
  try {
    const parsed = new URL(url);
    if (native) {
      // No Expo Go, aceite apenas o servidor e o caminho deste projeto, nunca qualquer exp://.
      const expected = new URL(nativeRedirect);
      if (
        parsed.protocol !== expected.protocol ||
        parsed.hostname !== expected.hostname ||
        parsed.port !== expected.port ||
        parsed.pathname.replace(/\/$/, '') !== expected.pathname.replace(/\/$/, '') ||
        parsed.username ||
        parsed.password
      )
        return null;
    }
    const params = new URLSearchParams(parsed.search);
    new URLSearchParams(parsed.hash.slice(1)).forEach((value, key) => params.set(key, value));
    return params;
  } catch {
    return null;
  }
}

export function authLinkError(params: URLSearchParams | null) {
  if (!params?.has('error') && !params?.has('error_code')) return '';
  // Não exibe tokens nem textos arbitrários recebidos pelo endereço do link.
  return 'Este link expirou ou não é válido. Solicite um novo e-mail de confirmação ou de recuperação de senha.';
}
