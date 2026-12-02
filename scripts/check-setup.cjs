const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { validateConfig } = require('./setup-config.cjs');

async function main() {
  const file = path.resolve(__dirname, '..', '.env');
  if (!fs.existsSync(file))
    throw new Error(
      'Ainda nao existe .env. Crie seu projeto Supabase e execute corepack pnpm setup.',
    );
  const env = parseEnv(fs.readFileSync(file, 'utf8'));
  const url = env.EXPO_PUBLIC_SUPABASE_URL;
  const key = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const error = validateConfig(url, key);
  if (error) throw new Error(error);
  console.log('OK: formato da URL e da chave publica. Os valores nao serao exibidos.');
  const request = async (endpoint) => {
    const response = await fetch(`${url.replace(/\/$/, '')}${endpoint}`, {
      headers: { apikey: key },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      if ([401, 403].includes(response.status))
        throw new Error('Acesso recusado. Confira se a chave publishable pertence a esse projeto.');
      if ([400, 404].includes(response.status))
        throw new Error(
          'Servico de autenticacao indisponivel nesse endereco. Confira a Project URL e se o projeto esta ativo.',
        );
      throw new Error(
        `O Supabase respondeu com HTTP ${response.status}. Confira se o projeto esta ativo.`,
      );
    }
    return response.json();
  };
  const settings = await request('/auth/v1/settings');
  if (!settings.external?.email) throw new Error('Habilite o provedor Email em Authentication.');
  if (settings.disable_signup) throw new Error('Habilite novos cadastros em Authentication.');
  console.log('OK: servico de autenticacao acessivel; provedor Email habilitado.');
  if (settings.mailer_autoconfirm) {
    console.log(
      'ATENCAO: confirmacao de e-mail desativada. Ative Confirm email antes dos testes de confirmacao.',
    );
  }
  // As tabelas exigem login; uma consulta anônima não serve para validar suas permissões.
  console.log('PENDENTE DE VALIDACAO AUTENTICADA: tabelas, permissoes e politicas RLS.');
  console.log('As tabelas de medicamentos nao sao consultadas anonimamente por este comando.');
  console.log(
    'Esta verificacao NAO comprova politicas RLS, entrega de e-mails, links ou notificacoes.',
  );
  console.log('Siga TESTAR.md para validar esses fluxos. Nenhuma conta ou dose foi criada.');
}
main().catch((error) => {
  const message = /fetch failed|timeout|aborted/i.test(error.message)
    ? 'Nao foi possivel conectar ao Supabase. Verifique internet, URL e se o projeto esta ativo.'
    : error.message;
  console.error(`PENDENTE: ${message}`);
  process.exitCode = 1;
});
