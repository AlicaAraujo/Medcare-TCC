// Simula o serviço de autenticação; nenhum e-mail real é enviado.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const baseURL = process.env.MEDCARE_TEST_URL || 'http://localhost:8084';

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const user = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'qa@example.com',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { full_name: 'Conta QA' },
    created_at: new Date().toISOString(),
  };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated' })}.test`;
  const session = {
    access_token: token,
    refresh_token: 'qa-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user,
  };
  const calls = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://medcare-qa.supabase.co/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postDataJSON();
    calls.push({ path: url.pathname, body, redirect: url.searchParams.get('redirect_to') });
    let result = {};
    let status = 200;
    switch (url.pathname) {
      case '/auth/v1/signup':
        result = {
          user: body?.email === 'existing@example.com' ? { ...user, identities: [] } : user,
          session: null,
        };
        break;
      case '/auth/v1/resend':
      case '/auth/v1/recover':
        if (body?.email === 'quota@example.com') {
          status = 429;
          result = { code: 'over_email_send_rate_limit', msg: 'Email rate limit exceeded' };
        }
        break;
      case '/auth/v1/token':
        if (body?.password === 'wrong-password') {
          status = 400;
          result = { code: 'invalid_credentials', msg: 'Invalid login credentials' };
        } else result = session;
        break;
      case '/auth/v1/user':
        result = user;
        break;
      case '/rest/v1/medications':
      case '/rest/v1/dose_logs':
        result = [];
        break;
      case '/auth/v1/logout':
        status = 204;
        break;
      default:
        throw new Error(`Unexpected request: ${url.pathname}`);
    }
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: status === 204 ? '' : JSON.stringify(result),
    });
  });
  try {
    await page.goto(baseURL, { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
    await page.getByLabel('Seu nome', { exact: true }).fill('Conta QA');
    await page.getByLabel('E-mail', { exact: true }).fill('qa@example.com');
    await page.getByLabel('Senha', { exact: true }).fill('qa-original-password');
    await page.getByLabel('Confirme a senha', { exact: true }).fill('qa-original-password');
    await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
    await page.getByText('Confira seu e-mail', { exact: true }).waitFor();
    assert.equal(calls.find((call) => call.path.endsWith('/signup')).redirect, baseURL);
    await page.getByRole('button', { name: 'Voltar para entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Não recebi a confirmação', exact: true }).click();
    await page.getByRole('button', { name: 'Reenviar confirmação', exact: true }).click();
    await page.getByText('Confira seu e-mail', { exact: true }).waitFor();
    assert.equal(calls.find((call) => call.path.endsWith('/resend')).body.type, 'signup');
    await page.getByRole('button', { name: 'Voltar para entrar', exact: true }).last().click();
    await page.getByRole('button', { name: 'Criar uma conta', exact: true }).click();
    await page.getByLabel('E-mail', { exact: true }).fill('existing@example.com');
    await page.getByLabel('Senha', { exact: true }).fill('qa-original-password');
    await page.getByLabel('Confirme a senha', { exact: true }).fill('qa-original-password');
    await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
    await page
      .getByText('Este e-mail já possui uma conta. Entre ou use “Esqueci minha senha”.', {
        exact: true,
      })
      .waitFor();
    assert.equal(await page.getByText('Confira seu e-mail', { exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Já tenho uma conta', exact: true }).click();
    await page.getByLabel('E-mail', { exact: true }).fill('qa@example.com');
    await page.getByLabel('Senha', { exact: true }).fill('wrong-password');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page
      .getByText(
        'Não foi possível entrar com esse e-mail e senha. Confira os dados ou use “Esqueci minha senha”.',
        { exact: true },
      )
      .waitFor();
    await page.getByRole('button', { name: 'Esqueci minha senha', exact: true }).click();
    await page.getByLabel('E-mail', { exact: true }).fill('quota@example.com');
    await page.getByRole('button', { name: 'Enviar link', exact: true }).click();
    await page.getByText(/O limite de envio de e-mails foi atingido/).waitFor();
    assert.equal(await page.getByText('Confira seu e-mail', { exact: true }).count(), 0);
    await page.getByLabel('E-mail', { exact: true }).fill('qa@example.com');
    await page.getByRole('button', { name: 'Enviar link', exact: true }).click();
    await page.getByText('Confira seu e-mail', { exact: true }).waitFor();
    assert.equal(calls.find((call) => call.path.endsWith('/recover')).redirect, baseURL);
    await page.goto(
      `${baseURL}/#access_token=${token}&refresh_token=qa-refresh&token_type=bearer&expires_in=3600&type=recovery`,
    );
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByLabel('Nova senha', { exact: true }).fill('qa-updated-password');
    await page.getByLabel('Confirme a senha', { exact: true }).fill('qa-updated-password');
    await page.getByRole('button', { name: 'Salvar nova senha', exact: true }).click();
    await page.getByText('Senha atualizada', { exact: true }).waitFor();
    assert.ok(
      calls.some(
        (call) => call.path.endsWith('/user') && call.body?.password === 'qa-updated-password',
      ),
    );
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await page.getByText('Vamos organizar sua rotina?', { exact: true }).waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: 'Início', exact: true }).waitFor();
    assert.equal(
      await page.getByRole('button', { name: 'Já tenho conta', exact: true }).count(),
      0,
    );
    assert.deepEqual(errors, []);
    console.log(
      'PASS: signup, resend, wrong password, recovery email, password recovery callback and persistent session. Backend simulated; no email sent.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
