// Test-only backend. Run against a dedicated Expo server on 8084 configured with
// EXPO_PUBLIC_SUPABASE_URL=https://medcare-qa.supabase.co and a non-secret dummy key.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const output = path.resolve('.expo/qa');
  fs.mkdirSync(output, { recursive: true });
  const user = { id: '11111111-1111-4111-8111-111111111111', email: 'qa@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Conta de teste' }, created_at: new Date().toISOString() };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated' })}.test-signature`;
  const session = { access_token, refresh_token: 'qa-refresh', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
  let medications = [];
  const logs = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://medcare-qa.supabase.co/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postDataJSON();
    let result = {};
    let status = 200;
    if (url.pathname === '/auth/v1/token') result = session;
    else if (url.pathname === '/auth/v1/logout') { status = 204; result = null; }
    else if (url.pathname === '/auth/v1/user') {
      if (body?.data) user.user_metadata = { ...user.user_metadata, ...body.data };
      result = user;
    } else if (url.pathname === '/rest/v1/medications') {
      if (request.method() === 'POST') {
        const row = { ...body, id: medications.length + 1 };
        medications.push(row); result = row;
      } else if (request.method() === 'PATCH') {
        const id = Number(url.searchParams.get('id')?.replace('eq.', ''));
        medications = medications.map(row => row.id === id ? { ...row, ...body } : row);
        result = medications.find(row => row.id === id);
      } else result = medications;
    } else if (url.pathname === '/rest/v1/dose_logs') {
      if (request.method() === 'POST') { logs.push({ ...body, id: logs.length + 1 }); status = 201; result = null; }
      else result = logs;
    } else throw new Error(`Unexpected QA request: ${url.pathname}`);
    await route.fulfill({ status, contentType: 'application/json', body: result === null ? '' : JSON.stringify(result) });
  });
  try {
    await page.goto('http://localhost:8084', { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByRole('button', { name: 'Já tenho conta', exact: true }).click();
    await page.getByLabel('E-mail', { exact: true }).fill(user.email);
    await page.getByLabel('Senha', { exact: true }).fill('qa-test-password');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByText('Vamos organizar sua rotina?', { exact: true }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'home-empty-mobile.png'), fullPage: true });
    await page.getByRole('tab', { name: 'Remédios', exact: true }).click();
    await page.getByRole('button', { name: 'Adicionar medicamento', exact: true }).click();
    await page.getByLabel('Nome do medicamento', { exact: true }).fill('Medicamento de teste');
    await page.getByLabel('Dosagem', { exact: true }).fill('10 mg');
    await page.getByLabel('Quantidade por dose', { exact: true }).fill('1 comprimido');
    await page.getByLabel('Horário diário', { exact: true }).fill('29:00');
    await page.getByRole('button', { name: 'Salvar medicamento', exact: true }).click();
    await page.getByText('Informe um horário válido, entre 00:00 e 23:59.', { exact: true }).waitFor();
    await page.getByLabel('Horário diário', { exact: true }).fill('08:00');
    await page.getByRole('button', { name: 'Salvar medicamento', exact: true }).click();
    await page.getByText('Medicamento cadastrado', { exact: true }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'confirmation-mobile.png'), fullPage: true });
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    assert.equal(medications.length, 1);
    assert.equal(medications[0].user_id, user.id);
    await page.getByRole('tab', { name: 'Início', exact: true }).click();
    await page.getByRole('button', { name: 'Medicamento de teste, 08:00', exact: true }).click();
    await page.getByRole('button', { name: 'Tomei esta dose', exact: true }).click();
    await page.getByText('Você tomou esta dose?', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
    await page.getByText('Dose registrada com sucesso.', { exact: true }).waitFor();
    assert.equal(logs.length, 1);
    await page.getByRole('tab', { name: 'Início', exact: true }).click();
    await page.getByRole('button', { name: 'Medicamento de teste, 08:00', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Tomei esta dose', exact: true }).count(), 0);
    await page.getByRole('tab', { name: 'Remédios', exact: true }).click();
    await page.getByRole('button', { name: 'Medicamento de teste, 08:00', exact: true }).click();
    await page.getByRole('button', { name: 'Excluir medicamento', exact: true }).click();
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    assert.equal(medications[0].is_active, true);
    await page.getByRole('button', { name: 'Excluir medicamento', exact: true }).click();
    await page.getByRole('button', { name: 'Excluir', exact: true }).click();
    await page.getByText('Medicamento removido da rotina.', { exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Histórico', exact: true }).click();
    await page.getByText('Medicamento de teste', { exact: true }).waitFor();
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(output, `history-${width}.png`), fullPage: true });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    await page.getByRole('tab', { name: 'Perfil', exact: true }).click();
    await page.getByLabel('Nome', { exact: true }).fill('Nome atualizado');
    await page.getByRole('button', { name: 'Salvar nome', exact: true }).click();
    await page.getByText('Nome atualizado.', { exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Início', exact: true }).click();
    await page.getByRole('button', { name: 'Sair da conta', exact: true }).click();
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await page.getByRole('button', { name: 'Já tenho conta', exact: true }).waitFor();
    assert.equal(await page.evaluate(id => localStorage.getItem(`medcare:account:${id}:cache:v1`), user.id), null);
    assert.deepEqual(errors, []);
    console.log('PASS: authenticated empty state, create, confirmation, record once, archive/cancel, preserved history, profile, logout, responsive layout. Backend simulated only in tests.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
