function validateConfig(url, key) {
  if (!url || !key) return 'Faltam URL e/ou chave publica. Execute corepack pnpm setup.';
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== 'https:' ||
      !parsed.hostname.endsWith('.supabase.co') ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      !['', '/'].includes(parsed.pathname) ||
      parsed.port ||
      /SEU-PROJETO/i.test(url)
    ) {
      return 'Use a Project URL HTTPS original do projeto hospedado no Supabase.';
    }
  } catch {
    return 'A URL do projeto nao e valida.';
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    return 'Use uma chave publishable (sb_publishable_...). Chaves secretas e service_role nao sao permitidas.';
  }
  return null;
}
module.exports = { validateConfig };
