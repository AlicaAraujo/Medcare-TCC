export function authLinkParams(url: string, native = false): URLSearchParams | null {
  try {
    const parsed = new URL(url);
    if (native && (parsed.protocol !== 'medcare:' || parsed.hostname !== 'auth' ||
      !['', '/'].includes(parsed.pathname) || parsed.username || parsed.password || parsed.port)) return null;
    const params = new URLSearchParams(parsed.search);
    new URLSearchParams(parsed.hash.slice(1)).forEach((value, key) => params.set(key, value));
    return params;
  } catch { return null; }
}

export function authLinkError(params: URLSearchParams | null) {
  if (!params?.has('error') && !params?.has('error_code')) return '';
  // Do not show server-provided HTML, tokens or arbitrary query text to the user.
  return 'Este link expirou ou não é válido. Solicite um novo e-mail de confirmação ou de recuperação de senha.';
}
