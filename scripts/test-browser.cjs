const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function stop(child) {
  if (child.exitCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    await new Promise((resolve, reject) => {
      const cleanup = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
        windowsHide: true,
        stdio: 'ignore',
      });
      cleanup.once('error', reject);
      cleanup.once('exit', resolve);
    });
  } else child.kill('SIGTERM');
}
function test(file, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'tests', file)], {
      cwd: root,
      env,
      stdio: 'inherit',
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      void stop(child).finally(() => reject(new Error(`Tempo esgotado: ${file}`)));
    }, 240000);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(new Error(`${file}: codigo ${code}`));
    });
  });
}
async function suite(configured, files) {
  const port = await freePort();
  const baseURL = `http://localhost:${port}`;
  const env = {
    ...process.env,
    CI: '1',
    EXPO_NO_TELEMETRY: '1',
    EXPO_NO_DOTENV: '1',
    EXPO_PUBLIC_SUPABASE_URL: configured ? 'https://medcare-qa.supabase.co' : '',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: configured ? 'sb_publishable_qa_only' : '',
    MEDCARE_TEST_URL: baseURL,
  };
  const server = spawn(
    process.execPath,
    [path.join(root, 'node_modules/expo/bin/cli'), 'start', '--port', String(port), '--offline'],
    { cwd: root, env, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true },
  );
  let startupError;
  server.once('error', (error) => {
    startupError = error;
  });
  try {
    let ready = false;
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
      if (startupError) throw startupError;
      if (server.exitCode !== null)
        throw new Error('O servidor de teste encerrou antes de iniciar.');
      try {
        const response = await fetch(`${baseURL}/status`, { signal: AbortSignal.timeout(2000) });
        if ((await response.text()).includes('packager-status:running')) {
          ready = true;
          break;
        }
      } catch {
        // Aguarda apenas o servidor de teste, sem reutilizar o aplicativo aberto pela pessoa.
      }
      await delay(500);
    }
    if (!ready) throw new Error('O servidor de teste nao iniciou em 120 segundos.');
    for (const file of files) await test(file, env);
  } finally {
    await stop(server);
  }
}
(async () => {
  if (process.argv.includes('--account')) await suite(true, ['browser-account.cjs']);
  else {
    await suite(false, ['browser-smoke.cjs']);
    await suite(true, ['browser-auth.cjs', 'browser-account.cjs']);
  }
  console.log('PASS: suites selecionadas concluidas. Servidores temporarios encerrados.');
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
