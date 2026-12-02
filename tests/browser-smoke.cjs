// Valida as telas públicas sem configurar um serviço de autenticação real.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const baseURL = process.env.MEDCARE_TEST_URL || 'http://localhost:8081';

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const output = path.resolve('.expo/qa');
  fs.mkdirSync(output, { recursive: true });
  try {
    await page.goto(baseURL, { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByRole('button', { name: 'Já tenho conta', exact: true }).waitFor();
    assert.equal(await page.getByLabel('E-mail', { exact: true }).count(), 0);
    for (const width of [1366, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(output, `welcome-${width}.png`), fullPage: true });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true,
      );
    }
    await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
    await page.getByLabel('Seu nome', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Voltar ao início', exact: true }).click();
    await page.getByRole('button', { name: 'Já tenho conta', exact: true }).click();
    await page.getByRole('button', { name: 'Voltar ao início', exact: true }).click();
    await page.getByRole('button', { name: 'Já tenho conta', exact: true }).click();
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'login-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByText('Informe um e-mail válido.', { exact: true }).waitFor();
    await page.getByLabel('E-mail', { exact: true }).fill('teste@example.com');
    await page.getByLabel('Senha', { exact: true }).fill('secret-test-password');
    await page.getByRole('button', { name: 'Mostrar senha', exact: true }).click();
    assert.equal(
      await page.getByLabel('Senha', { exact: true }).evaluate((input) => input.type),
      'text',
    );
    await page.getByRole('button', { name: 'Ocultar senha', exact: true }).click();
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page
      .getByText('O acesso está temporariamente indisponível. Tente novamente mais tarde.', {
        exact: true,
      })
      .waitFor();
    assert.equal(await page.getByRole('tab', { name: 'Início' }).count(), 0);
    await page.getByRole('button', { name: 'Criar uma conta', exact: true }).click();
    await page.getByLabel('Seu nome', { exact: true }).fill('Usuária de teste');
    await page.getByLabel('Senha', { exact: true }).fill('123');
    await page.getByLabel('Confirme a senha', { exact: true }).fill('456');
    await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
    await page.getByText('Use uma senha com pelo menos 8 caracteres.', { exact: true }).waitFor();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(output, `register-${width}.png`), fullPage: true });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true,
      );
    }
    await page.getByRole('button', { name: 'Já tenho uma conta', exact: true }).click();
    await page.getByRole('button', { name: 'Esqueci minha senha', exact: true }).click();
    await page.getByRole('button', { name: 'Enviar link', exact: true }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'recovery-mobile.png'), fullPage: true });
    await page.getByRole('button', { name: 'Voltar para entrar', exact: true }).click();
    await page.getByRole('button', { name: 'Não recebi a confirmação', exact: true }).click();
    assert.equal(await page.getByLabel('Senha', { exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Reenviar confirmação', exact: true }).click();
    await page
      .getByText('O acesso está temporariamente indisponível. Tente novamente mais tarde.', {
        exact: true,
      })
      .waitFor();
    await page.goto(`${baseURL}/#error=access_denied&error_code=otp_expired`);
    await page.reload({ waitUntil: 'networkidle' });
    await page
      .getByText(
        'Este link expirou ou não é válido. Solicite um novo e-mail de confirmação ou de recuperação de senha.',
        { exact: true },
      )
      .waitFor();
    await page.getByRole('button', { name: 'Fechar aviso', exact: true }).click();
    assert.equal(
      await page.getByRole('button', { name: 'Salvar nova senha', exact: true }).count(),
      0,
    );
    assert.deepEqual(errors, []);
    console.log(
      'PASS: welcome, both entry paths, back navigation, login gate, field validation, visibility toggle, registration, recovery and 320/390/1366 layouts.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
