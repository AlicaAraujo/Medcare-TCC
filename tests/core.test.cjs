const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, overrides = {}, globals = {}) {
  const filename = path.resolve(__dirname, '..', file);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const context = {
    exports, Date, JSON, URL, URLSearchParams, console, ...globals,
    require(name) {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name.startsWith('.')) return load(path.relative(path.resolve(__dirname, '..'), path.resolve(path.dirname(filename), `${name}.ts`)), overrides, globals);
      return require(name);
    },
  };
  vm.runInNewContext(source, context, { filename });
  return exports;
}

test('hours and required prescription fields reject invalid input', () => {
  const { validTime, validateMedication, validEmail } = load('src/domain.ts');
  for (const value of ['00:00', '08:30', '23:59']) assert.equal(validTime(value), true);
  for (const value of ['24:00', '29:00', '12:60', '8:30', '', 'foo']) assert.equal(validTime(value), false);
  assert.equal(validEmail(' name@example.com '), true);
  assert.equal(validEmail('name@'), false);
  assert.ok(validateMedication({ name: ' ', dosage: '10 mg', quantity: '1', time: '08:00' }));
});

test('dates use local calendar boundaries including month changes', () => {
  const { localDate, startDate } = load('src/domain.ts');
  assert.equal(localDate(new Date(2026, 9, 20, 23, 59)), '2026-10-20');
  assert.equal(startDate(7, new Date(2026, 9, 3, 23, 59)), '2026-09-27');
  assert.equal(startDate(1, new Date(2026, 9, 3)), '2026-10-03');
});

test('web cache isolates users and preserves legacy data', () => {
  const entries = new Map([['medcare-web-db', '{"legacy":true}']]);
  const localStorage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
  const db = load('src/database.ts', {}, { localStorage });
  assert.equal(db.readCache('alice'), null);
  db.writeCache('alice', { medications: [{ id: 1 }], logs: [] });
  assert.equal(db.readCache('bob'), null);
  db.writeCache('bob', { medications: [{ id: 2 }], logs: [] });
  db.clearCache('alice');
  assert.equal(db.readCache('alice'), null);
  assert.equal(db.readCache('bob').medications[0].id, 2);
  assert.equal(entries.get('medcare-web-db'), '{"legacy":true}');
});

test('native SQLite cache isolates users and deletion is scoped', () => {
  const { DatabaseSync } = require('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  const api = {
    openDatabaseSync: () => ({
      execSync: sql => sqlite.exec(sql),
      runSync: (sql, ...args) => sqlite.prepare(sql).run(...args),
      getFirstSync: (sql, ...args) => sqlite.prepare(sql).get(...args),
    }),
  };
  const db = load('src/database.native.ts', { 'expo-sqlite': api });
  db.writeCache('alice', { medications: [{ id: 1 }], logs: [] });
  db.writeCache('bob', { medications: [{ id: 2 }], logs: [] });
  db.clearCache('alice');
  assert.equal(db.readCache('alice'), null);
  assert.equal(db.readCache('bob').medications[0].id, 2);
  sqlite.close();
});

function repository(result) {
  const calls = [];
  const query = {};
  for (const method of ['select', 'eq', 'gte', 'order', 'update', 'insert']) {
    query[method] = (...args) => { calls.push([method, ...args]); return query; };
  }
  query.single = async () => result;
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  const supabase = { from: table => { calls.push(['from', table]); return query; } };
  return { api: load('src/repository.ts', { './supabase': { supabase } }), calls };
}

test('medication updates and archives always filter by owner', async () => {
  const { api, calls } = repository({ data: { id: 7, time: '08:00:00', name: 'Own record' }, error: null });
  await api.saveMedication('alice', { id: 7, name: 'Own record', dosage: '10 mg', quantity: '1', time: '08:00', notes: '', reminderEnabled: false });
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'alice'));
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'id' && call[2] === 7));
  calls.length = 0;
  await api.archiveMedication('bob', 7);
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'bob'));
});

test('duplicate dose constraint is handled without recording twice', async () => {
  const { api } = repository({ error: { code: '23505' } });
  assert.equal(await api.recordDose('alice', { id: 3 }, '2026-10-20', 'taken'), false);
  const failed = repository({ error: { code: '42501', message: 'Permission denied' } });
  await assert.rejects(() => failed.api.recordDose('alice', { id: 3 }, '2026-10-20', 'taken'));
});

test('setup accepts only hosted Supabase URL and a publishable key', () => {
  const { validateConfig } = require('../scripts/setup-config.cjs');
  assert.equal(validateConfig('https://project.supabase.co', 'sb_publishable_test-key'), null);
  for (const url of ['http://project.supabase.co', 'https://evil.example', 'https://project.supabase.co@evil.example',
    'https://project.supabase.co?token=secret', 'https://project.supabase.co/rest/v1', 'https://SEU-PROJETO.supabase.co']) {
    assert.ok(validateConfig(url, 'sb_publishable_test-key'));
  }
  for (const key of ['', 'SUA_CHAVE_PUBLICAVEL', 'sb_secret_unsafe', 'service_role', 'eyJhbGciOiJIUzI1NiJ9.secret']) {
    assert.ok(validateConfig('https://project.supabase.co', key));
  }
});

test('auth links validate exact native destination and do not echo errors or tokens', () => {
  const { authLinkParams, authLinkError } = load('src/authLinks.ts');
  const params = authLinkParams('medcare://auth#access_token=test&refresh_token=refresh&type=recovery', true);
  assert.equal(params.get('type'), 'recovery');
  assert.equal(params.get('access_token'), 'test');
  for (const url of ['medcare://auth.evil', 'medcare://auth/other', 'https://auth', 'medcare://user@auth']) {
    assert.equal(authLinkParams(url, true), null);
  }
  const message = authLinkError(authLinkParams('http://localhost:8081/#error=access_denied&error_description=secret-token'));
  assert.match(message, /expirou/);
  assert.equal(message.includes('secret-token'), false);
  assert.equal(authLinkError(params), '');
});

function notificationApi({ allowed = true, canAskAgain = true, existing = [] } = {}) {
  const scheduled = [];
  const canceled = [];
  let requested = 0;
  const api = {
    setNotificationHandler() {},
    AndroidImportance: { HIGH: 4 },
    SchedulableTriggerInputTypes: { DAILY: 'daily', TIME_INTERVAL: 'timeInterval' },
    setNotificationChannelAsync: async () => {},
    getPermissionsAsync: async () => ({ granted: allowed, canAskAgain }),
    requestPermissionsAsync: async () => { requested++; return { granted: allowed }; },
    getAllScheduledNotificationsAsync: async () => existing,
    cancelScheduledNotificationAsync: async id => { canceled.push(id); },
    scheduleNotificationAsync: async value => { scheduled.push(value); return 'new'; },
    cancelAllScheduledNotificationsAsync: async () => { canceled.push('all'); },
  };
  return {
    module: load('src/notifications.native.ts', { 'expo-notifications': api, 'react-native': { Platform: { OS: 'android' } } }),
    scheduled, canceled, requested: () => requested,
  };
}

test('notification test is real scheduling, scoped to account and replaces earlier tests', async () => {
  const mock = notificationApi({ existing: [{ identifier: 'old-test', content: { data: { test: true } } }] });
  await mock.module.scheduleTestNotification('alice');
  assert.deepEqual(mock.canceled, ['old-test']);
  assert.equal(mock.scheduled.length, 1);
  assert.equal(mock.scheduled[0].trigger.seconds, 10);
  assert.equal(mock.scheduled[0].content.data.userId, 'alice');
  assert.equal(mock.scheduled[0].content.data.test, true);
});

test('blocked notifications never report a scheduled test or repeatedly ask permission', async () => {
  const mock = notificationApi({ allowed: false, canAskAgain: false });
  assert.equal(await mock.module.notificationPermission(), 'denied');
  await assert.rejects(() => mock.module.scheduleTestNotification('alice'), /Permita/);
  assert.equal(mock.scheduled.length, 0);
  assert.equal(mock.requested(), 0);
});

test('notification sync removes other accounts and preserves only own test and current daily reminder', async () => {
  const mock = notificationApi({ existing: [
    { identifier: 'own-test', content: { data: { userId: 'alice', test: true } } },
    { identifier: 'other-test', content: { data: { userId: 'bob', test: true } } },
    { identifier: 'daily', content: { data: { userId: 'alice', medicationId: 1, time: '08:00' } } },
    { identifier: 'old-time', content: { data: { userId: 'alice', medicationId: 2, time: '09:00' } } },
  ] });
  await mock.module.syncNotifications('alice', [
    { id: 1, active: true, reminderEnabled: true, time: '08:00' },
    { id: 2, active: true, reminderEnabled: true, time: '10:00' },
  ]);
  assert.deepEqual(mock.canceled, ['other-test', 'old-time']);
  assert.equal(mock.scheduled.length, 1);
  assert.equal(mock.scheduled[0].trigger.hour, 10);
  await mock.module.clearNotifications();
  assert.equal(mock.canceled.at(-1), 'all');
});

test('web notification test explicitly refuses unsupported delivery', async () => {
  const api = load('src/notifications.ts');
  assert.equal(api.notificationsSupported, false);
  await assert.rejects(() => api.scheduleTestNotification('alice'), /celular/);
});
