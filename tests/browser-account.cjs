// O executor cria um servidor isolado; as rotas abaixo simulam apenas contas de teste.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const baseURL = process.env.MEDCARE_TEST_URL || 'http://localhost:8084';

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const output = path.resolve('.expo/qa');
  fs.mkdirSync(output, { recursive: true });
  const user = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'qa@example.com',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { full_name: 'Conta de teste' },
    created_at: new Date().toISOString(),
  };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated' })}.test-signature`;
  const session = {
    access_token,
    refresh_token: 'qa-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user,
  };
  let medications = [];
  let unavailable = false;
  const logs = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://medcare-qa.supabase.co/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (unavailable && url.pathname.startsWith('/rest/v1/')) {
      await route.abort('failed');
      return;
    }
    const body = request.postDataJSON();
    let result = {};
    let status = 200;
    if (url.pathname === '/auth/v1/token') result = session;
    else if (url.pathname === '/auth/v1/logout') {
      status = 204;
      result = null;
    } else if (url.pathname === '/auth/v1/user') {
      if (body?.data) user.user_metadata = { ...user.user_metadata, ...body.data };
      result = user;
    } else if (url.pathname === '/rest/v1/medications') {
      if (request.method() === 'POST') {
        const row = { ...body, id: medications.length + 1 };
        medications.push(row);
        result = row;
      } else if (request.method() === 'PATCH') {
        const id = Number(url.searchParams.get('id')?.replace('eq.', ''));
        medications = medications.map((row) => (row.id === id ? { ...row, ...body } : row));
        result = medications.find((row) => row.id === id);
      } else result = medications;
    } else if (url.pathname === '/rest/v1/dose_logs') {
      if (request.method() === 'POST') {
        logs.push({ ...body, id: logs.length + 1 });
        status = 201;
        result = null;
      } else result = logs;
    } else throw new Error(`Unexpected QA request: ${url.pathname}`);
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: result === null ? '' : JSON.stringify(result),
    });
  });
  try {
    await page.goto(baseURL, { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByRole('button', { name: 'Já tenho conta', exact: true }).click();
    await page.getByLabel('E-mail', { exact: true }).fill(user.email);
    await page.getByLabel('Senha', { exact: true }).fill('qa-test-password');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.getByText('Vamos organizar sua rotina?', { exact: true }).waitFor();
    assert.equal(await page.getByRole('progressbar').count(), 0);
    await page
      .getByRole('button', { name: 'Adicionar meu primeiro medicamento', exact: true })
      .waitFor();
    assert.equal(await page.getByRole('button', { name: 'Sair da conta', exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await page.getByRole('button', { name: 'Continuar aqui', exact: true }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'home-empty-mobile.png'), fullPage: true });
    await page.getByRole('tab', { name: 'Remédios', exact: true }).click();
    await page.getByRole('button', { name: 'Adicionar medicamento', exact: true }).click();
    await page.getByRole('button', { name: 'Salvar medicamento', exact: true }).click();
    await page.getByRole('heading', { name: 'Revise os campos', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Corrigir campos', exact: true }).click();
    await page
      .getByRole('heading', { name: 'Revise os campos', exact: true })
      .waitFor({ state: 'hidden' });
    for (const message of [
      'Informe o nome do medicamento.',
      'Informe a quantidade por dose, como 1 comprimido.',
      'Informe o horário da dose.',
    ]) {
      await page.getByText(message, { exact: true }).waitFor();
    }
    assert.equal(
      await page
        .getByLabel('Nome do medicamento', { exact: true })
        .evaluate((input) => getComputedStyle(input.parentElement).borderTopColor),
      'rgb(180, 63, 75)',
    );
    await page.screenshot({
      path: path.join(output, 'medication-field-errors.png'),
      fullPage: true,
    });
    await page.getByLabel('Nome do medicamento', { exact: true }).fill('Medicamento de teste');
    assert.equal(
      await page.getByText('Informe o nome do medicamento.', { exact: true }).count(),
      0,
    );
    await page.getByLabel('Dosagem (opcional)', { exact: true }).fill('10 mg');
    await page.getByLabel('Quantidade por dose', { exact: true }).fill('1');
    await page.getByRole('button', { name: /Comprimido$/ }).click();
    await page.getByLabel('Horário diário', { exact: true }).fill('29:00');
    await page.getByRole('button', { name: 'Salvar medicamento', exact: true }).click();
    await page.getByRole('heading', { name: 'Revise os campos', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Corrigir campos', exact: true }).click();
    await page
      .getByRole('heading', { name: 'Revise os campos', exact: true })
      .waitFor({ state: 'hidden' });
    await page
      .getByText('Informe um horário válido, entre 00:00 e 23:59.', { exact: true })
      .waitFor();
    await page.getByLabel('Horário diário', { exact: true }).fill('');
    await page.getByLabel('Horário diário', { exact: true }).pressSequentially('0800');
    assert.equal(await page.getByLabel('Horário diário', { exact: true }).inputValue(), '08:00');
    assert.equal(
      await page
        .getByText('Informe um horário válido, entre 00:00 e 23:59.', { exact: true })
        .count(),
      0,
    );
    await page.getByLabel('Horário diário', { exact: true }).press('Backspace');
    assert.equal(await page.getByLabel('Horário diário', { exact: true }).inputValue(), '08:0');
    await page.getByLabel('Horário diário', { exact: true }).pressSequentially('0');
    await page.getByRole('button', { name: 'Salvar medicamento', exact: true }).click();
    await page.getByText('Medicamento cadastrado', { exact: true }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'confirmation-mobile.png'), fullPage: true });
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    assert.equal(medications.length, 1);
    assert.equal(medications[0].user_id, user.id);
    await page.getByRole('button', { name: 'Adicionar medicamento', exact: true }).click();
    await page.getByLabel('Nome do medicamento', { exact: true }).fill('  MEDICÁMENTO  de teste  ');
    await page.getByLabel('Dosagem (opcional)', { exact: true }).fill('10 mg');
    await page.getByLabel('Quantidade por dose', { exact: true }).fill('1');
    await page.getByLabel('Horário diário', { exact: true }).fill('0800');
    await page.getByRole('button', { name: 'Salvar medicamento', exact: true }).click();
    await page.getByRole('heading', { name: 'Medicamento já cadastrado', exact: true }).waitFor();
    assert.equal(medications.length, 1);
    await page.getByRole('button', { name: 'Voltar ao formulário', exact: true }).click();
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.getByRole('button', { name: 'Descartar', exact: true }).click();
    await page.getByLabel('Buscar medicamento', { exact: true }).fill('INEXISTENTE');
    await page.getByText('Nenhum medicamento encontrado', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Limpar busca', exact: true }).click();
    await page.getByLabel('Buscar medicamento', { exact: true }).fill('  MEDICAMENTO ');
    await page.screenshot({ path: path.join(output, 'medication-actions.png'), fullPage: true });
    await page.getByRole('button', { name: 'Editar Medicamento de teste', exact: true }).click();
    await page.getByRole('button', { name: 'Sair', exact: true }).waitFor();
    await page.getByLabel('Observações (opcional)', { exact: true }).fill('Alteracao descartada');
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.getByRole('button', { name: 'Continuar editando', exact: true }).click();
    assert.equal(
      await page.getByLabel('Observações (opcional)', { exact: true }).inputValue(),
      'Alteracao descartada',
    );
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.getByRole('button', { name: 'Descartar', exact: true }).click();
    assert.equal(medications[0].notes, '');
    await page.getByRole('button', { name: 'Editar medicamento', exact: true }).click();
    await page.getByLabel('Observações (opcional)', { exact: true }).fill('Alteracao salva');
    await page.getByRole('button', { name: 'Salvar medicamento', exact: true }).click();
    await page.getByText('Alterações salvas', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    assert.equal(medications[0].notes, 'Alteracao salva');
    await page.getByRole('tab', { name: 'Lembretes', exact: true }).click();
    await page
      .getByRole('switch', { name: 'Lembrete de Medicamento de teste', exact: true })
      .click();
    await page.getByText('Lembrete desativado.', { exact: true }).waitFor();
    assert.equal(medications[0].reminder_enabled, false);
    await page.screenshot({ path: path.join(output, 'reminder-off.png'), fullPage: true });
    await page
      .getByRole('switch', { name: 'Lembrete de Medicamento de teste', exact: true })
      .click();
    await page.getByText('Lembrete ativado.', { exact: true }).waitFor();
    await page.screenshot({ path: path.join(output, 'reminder-on.png'), fullPage: true });
    await page
      .getByRole('button', { name: 'Editar lembrete de Medicamento de teste', exact: true })
      .click();
    await page.getByLabel('Horário do lembrete', { exact: true }).fill('2500');
    await page.getByRole('button', { name: 'Salvar lembrete', exact: true }).click();
    await page.getByRole('heading', { name: 'Revise o horário', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Corrigir horário', exact: true }).click();
    await page
      .getByRole('heading', { name: 'Revise o horário', exact: true })
      .waitFor({ state: 'hidden' });
    await page.getByLabel('Horário do lembrete', { exact: true }).fill('0830');
    await page.getByRole('button', { name: 'Salvar lembrete', exact: true }).click();
    await page.getByText('Lembrete atualizado.', { exact: true }).waitFor();
    assert.equal(medications[0].time, '08:30');
    assert.equal(medications[0].notes, 'Alteracao salva');
    await page
      .getByRole('button', { name: 'Editar lembrete de Medicamento de teste', exact: true })
      .click();
    await page.getByLabel('Horário do lembrete', { exact: true }).fill('0800');
    await page.getByRole('button', { name: 'Salvar lembrete', exact: true }).click();
    await page
      .getByRole('button', { name: 'Editar lembrete de Medicamento de teste', exact: true })
      .waitFor();
    assert.equal(medications[0].time, '08:00');
    await page.getByRole('switch', { name: 'Lembretes gerais', exact: true }).click();
    await page
      .getByText('Avisos pausados. Seus horários continuam salvos.', { exact: true })
      .waitFor();
    assert.equal(user.user_metadata.reminder_preferences.enabled, false);
    assert.equal(medications[0].reminder_enabled, true);
    await page.getByRole('switch', { name: 'Lembretes gerais', exact: true }).click();
    await page.getByRole('switch', { name: 'Repetir alerta', exact: true }).click();
    await page.getByRole('radio', { name: 'Repetir a cada 15 min', exact: true }).click();
    await page.getByRole('radio', { name: 'Parar após 5 repetições', exact: true }).click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('[aria-label="Parar após 5 repetições"]')
          ?.getAttribute('aria-checked') === 'true',
    );
    assert.equal(user.user_metadata.reminder_preferences.repeat, true);
    assert.equal(user.user_metadata.reminder_preferences.interval, 15);
    assert.equal(user.user_metadata.reminder_preferences.limit, 5);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: 'Lembretes', exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="Repetir alerta"]')?.getAttribute('aria-checked') ===
        'true',
    );
    assert.equal(
      await page.getByRole('switch', { name: 'Repetir alerta', exact: true }).isChecked(),
      true,
    );
    assert.equal(
      await page.getByRole('radio', { name: 'Repetir a cada 15 min', exact: true }).isChecked(),
      true,
    );
    assert.equal(
      await page.getByRole('radio', { name: 'Parar após 5 repetições', exact: true }).isChecked(),
      true,
    );
    for (const width of [320, 390, 1366]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(400);
      await page.screenshot({
        path: path.join(output, `reminder-preferences-${width}.png`),
        fullPage: true,
      });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    await page.getByRole('button', { name: 'Som, vibração e permissões', exact: true }).click();
    await page.getByRole('switch', { name: 'Som dos lembretes', exact: true }).click();
    await page.getByRole('switch', { name: 'Vibração', exact: true }).click();
    assert.equal(user.user_metadata.reminder_preferences.sound, false);
    await page.getByRole('button', { name: 'Ajuda', exact: true }).click();
    await page
      .getByRole('heading', { name: 'Como funcionam as repetições?', exact: true })
      .waitFor();
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await page.getByRole('button', { name: 'Sobre o aplicativo', exact: true }).click();
    await page.getByRole('heading', { name: 'Sobre o aplicativo', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    for (const width of [320, 390, 1366]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(output, `settings-${width}.png`), fullPage: true });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    await page.getByRole('tab', { name: 'Início', exact: true }).click();
    await page.getByRole('button', { name: 'Ver dose', exact: true }).waitFor();
    for (const width of [320, 390, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      await page
        .getByRole('button', { name: 'Medicamento de teste, 08:00', exact: true })
        .scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({
        path: path.join(output, `home-populated-${width}.png`),
        fullPage: true,
      });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Medicamento de teste, 08:00', exact: true }).click();
    await page.getByRole('button', { name: 'Tomei esta dose', exact: true }).click();
    await page.getByText('Você tomou esta dose?', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
    await page.getByText('Dose registrada com sucesso.', { exact: true }).waitFor();
    assert.equal(logs.length, 1);
    for (const name of ['7 dias', '30 dias', 'Hoje']) {
      await page.getByRole('tab', { name, exact: true }).click();
      await page.getByText('Medicamento de teste', { exact: true }).waitFor();
    }
    await page.getByRole('tab', { name: 'Início', exact: true }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'home-taken.png'), fullPage: true });
    await page.getByRole('button', { name: 'Medicamento de teste, 08:00', exact: true }).click();
    assert.equal(
      await page.getByRole('button', { name: 'Tomei esta dose', exact: true }).count(),
      0,
    );
    await page.getByRole('tab', { name: 'Remédios', exact: true }).click();
    await page.getByRole('button', { name: 'Excluir Medicamento de teste', exact: true }).click();
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    assert.equal(medications[0].is_active, true);
    await page.getByRole('button', { name: 'Excluir Medicamento de teste', exact: true }).click();
    await page.getByRole('button', { name: 'Excluir', exact: true }).click();
    await page.getByRole('heading', { name: 'Medicamento removido', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Entendi', exact: true }).click();
    await page.getByText('Medicamento removido da rotina.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Adicionar medicamento', exact: true }).click();
    await page.getByLabel('Nome do medicamento', { exact: true }).fill('Outro medicamento');
    await page.getByLabel('Quantidade por dose', { exact: true }).fill('1');
    await page.getByRole('button', { name: /Comprimido$/ }).click();
    await page.getByLabel('Horário diário', { exact: true }).fill('09:00');
    await page.getByRole('button', { name: 'Salvar medicamento', exact: true }).click();
    await page.getByText('Medicamento cadastrado', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    assert.equal(medications[1].dosage, '');
    await page.getByText('Dosagem não informada · 1 comprimido', { exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Início', exact: true }).click();
    await page.getByRole('button', { name: 'Outro medicamento, 09:00', exact: true }).click();
    await page.getByRole('button', { name: 'Não tomei esta dose', exact: true }).click();
    await page.getByRole('button', { name: 'Confirmar registro', exact: true }).click();
    await page.getByText('Dose registrada com sucesso.', { exact: true }).waitFor();
    assert.equal(logs[1].status, 'missed');
    await page.getByRole('tab', { name: 'Início', exact: true }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'home-missed.png'), fullPage: true });
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const oldDate = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    logs.push({ ...logs[0], id: 3, scheduled_date: oldDate });
    unavailable = true;
    await page.reload({ waitUntil: 'networkidle' });
    await page
      .getByText('Sem conexão com sua conta. Exibindo os últimos dados salvos neste aparelho.', {
        exact: true,
      })
      .waitFor();
    await page.getByRole('button', { name: 'Outro medicamento, 09:00', exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Remédios', exact: true }).click();
    assert.equal(
      await page.getByRole('button', { name: 'Adicionar medicamento', exact: true }).isEnabled(),
      false,
    );
    unavailable = false;
    await page.getByRole('button', { name: 'Atualizar dados', exact: true }).click();
    await page.waitForFunction(
      () => !document.body.innerText.includes('Sem conexão com sua conta.'),
    );
    assert.equal(
      await page.getByRole('button', { name: 'Adicionar medicamento', exact: true }).isEnabled(),
      true,
    );
    await page.getByRole('tab', { name: 'Histórico', exact: true }).click();
    await page.getByText('Medicamento de teste', { exact: true }).waitFor();
    await page.getByRole('tab', { name: '7 dias', exact: true }).click();
    await page
      .getByRole('heading', {
        name: yesterday.toLocaleDateString('pt-BR', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        exact: true,
      })
      .waitFor();
    await page.getByRole('tab', { name: 'Hoje', exact: true }).click();
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(output, `history-${width}.png`), fullPage: true });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    await page.getByRole('tab', { name: 'Perfil', exact: true }).click();
    await page.getByRole('button', { name: 'Configurações', exact: true }).click();
    assert.equal(
      await page.getByRole('switch', { name: 'Som dos lembretes', exact: true }).isChecked(),
      false,
    );
    assert.equal(
      await page.getByRole('switch', { name: 'Vibração', exact: true }).isChecked(),
      false,
    );
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await page.getByLabel('Nome', { exact: true }).fill('Descartar este nome');
    await page.getByRole('button', { name: 'Cancelar alterações', exact: true }).click();
    assert.equal(await page.getByLabel('Nome', { exact: true }).inputValue(), 'Conta de teste');
    await page.getByLabel('Nome', { exact: true }).fill('Nome atualizado');
    await page.getByRole('button', { name: 'Salvar nome', exact: true }).click();
    await page.getByText('Nome atualizado.', { exact: true }).waitFor();
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({ path: path.join(output, `profile-${width}.png`), fullPage: true });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    await page.getByRole('tab', { name: 'Início', exact: true }).click();
    await page.getByRole('tab', { name: 'Perfil', exact: true }).click();
    await page.getByRole('button', { name: 'Sair da conta', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Sair da sua conta?', exact: true })
      .getByRole('button', { name: 'Sair', exact: true })
      .click();
    await page.getByRole('button', { name: 'Já tenho conta', exact: true }).waitFor();
    assert.equal(
      await page.evaluate((id) => localStorage.getItem(`medcare:account:${id}:cache:v1`), user.id),
      null,
    );
    assert.deepEqual(errors, []);
    console.log(
      'PASS: authenticated empty state, create/edit/discard, reminder preferences, taken/missed, history filters, archive/cancel, offline cache/reconnect, profile, logout, responsive layout. Backend simulated only in tests.',
    );
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'account-failure.png'), fullPage: true });
    console.error('QA preferences:', user.user_metadata.reminder_preferences);
    throw error;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
