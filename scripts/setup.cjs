const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const { validateConfig } = require('./setup-config.cjs');

async function main() {
  const file = path.resolve(__dirname, '..', '.env');
  const prompt = readline.createInterface({ input: stdin, output: stdout });
  try {
    console.log('Conectar o MedCare ao seu projeto Supabase.');
    console.log(
      'Use somente a Project URL e a chave publishable. Nunca informe senha, service_role ou chave secreta.',
    );
    console.log('Este assistente nao cria uma conta Supabase nem configura SMTP.');
    if (fs.existsSync(file)) {
      const answer = await prompt.question(
        'O arquivo .env ja existe. Substituir? Digite SIM para confirmar: ',
      );
      if (answer !== 'SIM') {
        console.log('Nenhum arquivo alterado.');
        return;
      }
    }
    const url = (await prompt.question('Project URL (https://...supabase.co): ')).trim();
    const key = (await prompt.question('Publishable key (sb_publishable_...): ')).trim();
    const error = validateConfig(url, key);
    if (error) throw new Error(error);
    fs.writeFileSync(
      file,
      `EXPO_PUBLIC_SUPABASE_URL=${url.replace(/\/$/, '')}\nEXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key}\n`,
    );
    console.log('.env configurado. Nao envie esse arquivo para o GitHub.');
    console.log('Execute corepack pnpm setup:check e reinicie o Expo.');
  } finally {
    prompt.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
