const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

test('dose registration waits until the scheduled minute and accepts earlier days', () => {
  const { doseIsDue } = load('src/domain.ts');
  const now = new Date(2026, 10, 20, 8, 29, 59);
  assert.equal(doseIsDue('2026-11-20', '08:30', now), false);
  assert.equal(doseIsDue('2026-11-20', '08:29', now), true);
  assert.equal(doseIsDue('2026-11-19', '23:59', now), true);
  assert.equal(doseIsDue('2026-11-21', '00:00', now), false);
});
test('quantity combines positive numbers with an explicit unit', () => {
  const { quantityText } = load('src/domain.ts');
  assert.equal(quantityText('1', 'comprimido', ''), '1 comprimido');
  assert.equal(quantityText('2', 'cápsula', ''), '2 cápsulas');
  assert.equal(quantityText('0,5', 'outro', 'mL'), '0,5 mL');
  for (const amount of ['0', '-1', 'abc', '1,2,3', ''])
    assert.equal(quantityText(amount, 'comprimido', ''), '');
  assert.equal(quantityText('1', 'outro', ''), '');
});
test('completed dose remains completed when its time is moved later today', async () => {
  const { localDate } = load('src/domain.ts');
  const mock = notificationApi();
  const meds = [{ id: 1, active: true, reminderEnabled: true, time: '23:59' }];
  await mock.module.syncNotifications('alice', meds, undefined, [
    { medicationId: 1, scheduledDate: localDate(), status: 'taken' },
  ]);
  const plan = mock.scheduled.find((n) => n.content.data.medicationId === 1);
  const next = new Date();
  next.setDate(next.getDate() + 1);
  assert.equal(localDate(new Date(plan.content.data.notBefore)), localDate(next));
});
test('closing the alarm notifies both app surfaces and unsubscribes on unmount', () => {
  const events = load('src/reminderLifecycle.ts');
  const seen = [];
  const stop = events.onReminderDismissed((id) => seen.push(id));
  events.reminderDismissed('dose');
  stop();
  events.reminderDismissed('ignored');
  assert.deepEqual(seen, ['dose']);
});

function load(file, overrides = {}, globals = {}) {
  const filename = path.resolve(__dirname, '..', file);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const context = {
    exports,
    Date,
    JSON,
    URL,
    URLSearchParams,
    console,
    ...globals,
    require(name) {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name.startsWith('.'))
        return load(
          path.relative(
            path.resolve(__dirname, '..'),
            path.resolve(path.dirname(filename), `${name}.ts`),
          ),
          overrides,
          globals,
        );
      return require(name);
    },
  };
  vm.runInNewContext(source, context, { filename });
  return exports;
}

test('hours and required prescription fields reject invalid input', () => {
  const { validTime, validateMedication, validEmail } = load('src/domain.ts');
  for (const value of ['00:00', '08:30', '23:59']) assert.equal(validTime(value), true);
  for (const value of ['24:00', '29:00', '12:60', '8:30', '', 'foo'])
    assert.equal(validTime(value), false);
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

test('duplicate medications ignore accents, spacing and quantity but allow other schedules and strengths', () => {
  const { isDuplicateMedication } = load('src/domain.ts');
  const existing = {
    id: 1,
    name: 'Tâmisa teste',
    dosage: '',
    time: '15:00',
    active: true,
    quantity: '1 comprimido',
  };
  const draft = { name: ' TAMISA   TESTE ', dosage: ' ', time: '15:00', quantity: '1' };
  assert.equal(isDuplicateMedication(draft, [existing]), true);
  assert.equal(isDuplicateMedication({ ...draft, id: 1 }, [existing]), false);
  assert.equal(isDuplicateMedication({ ...draft, time: '16:00' }, [existing]), false);
  assert.equal(isDuplicateMedication({ ...draft, dosage: '20 mg' }, [existing]), false);
  assert.equal(isDuplicateMedication(draft, [{ ...existing, active: false }]), false);
});

test('time mask supports typing, deletion and pasted times without accepting invalid hours', () => {
  const { formatTimeInput, validTime } = load('src/domain.ts');
  for (const [input, expected] of [
    ['', ''],
    ['0', '0'],
    ['08', '08'],
    ['083', '08:3'],
    ['0830', '08:30'],
    ['08:30', '08:30'],
    ['8:30', '08:30'],
    ['08:', '08'],
    ['2359', '23:59'],
    ['123456', '12:34'],
  ]) {
    assert.equal(formatTimeInput(input), expected);
  }
  assert.equal(validTime(formatTimeInput('2400')), false);
  assert.equal(validTime(formatTimeInput('1260')), false);
});

test('medication errors name only missing or invalid fields; dosage is optional', () => {
  const { medicationErrors, validateMedication, medicationDescription } = load('src/domain.ts');
  const valid = { name: 'Medicamento', dosage: '', quantity: '1 comprimido', time: '08:30' };
  assert.equal(validateMedication(valid), null);
  assert.equal(Object.keys(medicationErrors(valid)).length, 0);
  assert.equal(Object.keys(medicationErrors({ ...valid, quantity: ' ' })).join(), 'quantity');
  assert.equal(
    Object.keys(medicationErrors({ ...valid, name: '', time: '25:00' })).join(),
    'name,time',
  );
  assert.equal(medicationErrors({ ...valid, time: '' }).time, 'Informe o horário da dose.');
  assert.equal(medicationDescription(valid), 'Dosagem não informada · 1 comprimido');
});

test('next pending dose prioritizes upcoming times without hiding unresolved earlier doses', () => {
  const { nextPendingDose, searchText } = load('src/domain.ts');
  const meds = [
    { id: 1, name: 'Ácido', time: '08:00', active: true },
    { id: 2, name: 'B', time: '14:00', active: true },
    { id: 3, name: 'C', time: '12:00', active: false },
  ];
  assert.equal(nextPendingDose(meds, () => 'pending', '10:00').id, 2);
  assert.equal(nextPendingDose(meds, () => 'pending', '14:00').id, 2);
  assert.equal(nextPendingDose(meds, () => 'pending', '23:00').id, 1);
  assert.equal(nextPendingDose(meds, (id) => (id === 1 ? 'pending' : 'taken'), '10:00').id, 1);
  assert.equal(
    nextPendingDose(meds, () => 'missed', '10:00'),
    null,
  );
  assert.equal(
    nextPendingDose([], () => 'pending', '00:00'),
    null,
  );
  assert.equal(searchText('  ÁCIDO Fólico '), 'acido folico');
  assert.equal(meds[0].id, 1);
});

test('web cache isolates users and preserves legacy data', () => {
  const entries = new Map([['medcare-web-db', '{"legacy":true}']]);
  const localStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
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
      execSync: (sql) => sqlite.exec(sql),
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
    query[method] = (...args) => {
      calls.push([method, ...args]);
      return query;
    };
  }
  query.single = async () => result;
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  const supabase = {
    from: (table) => {
      calls.push(['from', table]);
      return query;
    },
  };
  return { api: load('src/repository.ts', { './supabase': { supabase } }), calls };
}

test('medication updates and archives always filter by owner', async () => {
  const { api, calls } = repository({
    data: { id: 7, time: '08:00:00', name: 'Own record' },
    error: null,
  });
  await api.saveMedication('alice', {
    id: 7,
    name: 'Own record',
    dosage: '10 mg',
    quantity: '1',
    time: '08:00',
    notes: '',
    reminderEnabled: false,
  });
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'alice'));
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'id' && call[2] === 7));
  calls.length = 0;
  await api.archiveMedication('bob', 7);
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'bob'));
});

test('saving unknown dosage preserves an empty value without inserting a fake dosage', async () => {
  const { api, calls } = repository({
    data: { id: 7, time: '08:00:00', name: 'Medicamento', dosage: '' },
    error: null,
  });
  await api.saveMedication('alice', {
    name: 'Medicamento',
    dosage: ' ',
    quantity: '1 comprimido',
    time: '08:00',
    notes: '',
    reminderEnabled: false,
  });
  assert.equal(calls.find((call) => call[0] === 'insert')[1].dosage, '');
});

test('reminder edits are owner scoped and preserve other medication fields', async () => {
  const { api, calls } = repository({ data: { id: 7 }, error: null });
  await api.updateReminder('alice', 7, '09:30', false);
  const row = calls.find((call) => call[0] === 'update')[1];
  assert.equal(row.time, '09:30');
  assert.equal(row.reminder_enabled, false);
  assert.equal(Object.hasOwn(row, 'name'), false);
  for (const [key, value] of [
    ['id', 7],
    ['user_id', 'alice'],
    ['is_active', true],
  ])
    assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === key && call[2] === value));
  calls.length = 0;
  await assert.rejects(api.updateReminder('alice', 7, '29:00', true));
  assert.equal(calls.length, 0);
  const duplicate = repository({ data: null, error: { code: '23505' } });
  await assert.rejects(duplicate.api.updateReminder('alice', 7, '08:00', true), {
    name: 'DuplicateMedicationError',
  });
});

test('duplicate dose constraint is handled without recording twice', async () => {
  const { api } = repository({ error: { code: '23505' } });
  assert.equal(
    await api.recordDose('alice', { id: 3, time: '08:00' }, '2026-10-20', 'taken'),
    false,
  );
  const failed = repository({ error: { code: '42501', message: 'Permission denied' } });
  await assert.rejects(() =>
    failed.api.recordDose('alice', { id: 3, time: '08:00' }, '2026-10-20', 'taken'),
  );
});
test('future doses are rejected before any database write', async () => {
  const { api, calls } = repository({ error: null });
  await assert.rejects(
    api.recordDose('alice', { id: 3, time: '08:00' }, '2099-01-01', 'taken'),
    /a partir das 08:00/,
  );
  assert.equal(calls.length, 0);
});

test('setup accepts only hosted Supabase URL and a publishable key', () => {
  const { validateConfig } = require('../scripts/setup-config.cjs');
  assert.equal(validateConfig('https://project.supabase.co', 'sb_publishable_test-key'), null);
  for (const url of [
    'http://project.supabase.co',
    'https://evil.example',
    'https://project.supabase.co@evil.example',
    'https://project.supabase.co?token=secret',
    'https://project.supabase.co/rest/v1',
    'https://SEU-PROJETO.supabase.co',
  ]) {
    assert.ok(validateConfig(url, 'sb_publishable_test-key'));
  }
  for (const key of [
    '',
    'SUA_CHAVE_PUBLICAVEL',
    'sb_secret_unsafe',
    'service_role',
    'eyJhbGciOiJIUzI1NiJ9.secret',
  ]) {
    assert.ok(validateConfig('https://project.supabase.co', key));
  }
});

test('auth links validate exact native destination and do not echo errors or tokens', () => {
  const { authLinkParams, authLinkError } = load('src/authLinks.ts');
  const params = authLinkParams(
    'medcare://auth#access_token=test&refresh_token=refresh&type=recovery',
    true,
  );
  assert.equal(params.get('type'), 'recovery');
  assert.equal(params.get('access_token'), 'test');
  for (const url of [
    'medcare://auth.evil',
    'medcare://auth/other',
    'https://auth',
    'medcare://user@auth',
  ]) {
    assert.equal(authLinkParams(url, true), null);
  }
  const message = authLinkError(
    authLinkParams('http://localhost:8081/#error=access_denied&error_description=secret-token'),
  );
  assert.match(message, /expirou/);
  assert.equal(message.includes('secret-token'), false);
  assert.equal(authLinkError(params), '');
});

test('Expo Go recovery links accept only the current project host, port and auth path', () => {
  const { authLinkParams } = load('src/authLinks.ts');
  const redirect = 'exp://192.168.1.7:8081/--/auth';
  const params = authLinkParams(
    `${redirect}?type=recovery#access_token=test&refresh_token=refresh`,
    true,
    redirect,
  );
  assert.equal(params.get('type'), 'recovery');
  assert.equal(params.get('access_token'), 'test');
  assert.equal(params.get('refresh_token'), 'refresh');
  for (const address of [
    'exp://192.168.1.8:8081/--/auth',
    'exp://192.168.1.7:8082/--/auth',
    'exp://192.168.1.7:8081/--/other',
    'https://192.168.1.7:8081/--/auth',
    'exp://user@192.168.1.7:8081/--/auth',
    'medcare://auth',
  ]) {
    assert.equal(authLinkParams(address, true, redirect), null);
  }
});

test('auth redirects use the browser origin or the native runtime link', () => {
  const overrides = {
    'react-native-url-polyfill/auto': {},
    '@react-native-async-storage/async-storage': {},
    '@supabase/supabase-js': {},
    'expo-linking': { createURL: (path) => `exp://192.168.1.7:8081/--/${path}` },
  };
  for (const platform of ['web', 'android', 'ios']) {
    const { authRedirect } = load(
      'src/supabase.ts',
      { ...overrides, 'react-native': { Platform: { OS: platform } } },
      { process: { env: {} }, window: { location: { origin: 'http://localhost:8082' } } },
    );
    assert.equal(
      authRedirect(),
      platform === 'web' ? 'http://localhost:8082' : 'exp://192.168.1.7:8081/--/auth',
    );
  }
});

test('auth feedback separates email quota, duplicate accounts and ambiguous credentials', () => {
  const { authError, isRepeatedSignup } = load('src/authFeedback.ts');
  assert.match(
    authError({ code: 'over_email_send_rate_limit', status: 429 }),
    /limite de envio de e-mails/,
  );
  assert.match(
    authError({
      status: 429,
      message: 'For security purposes, you can only request this after 42 seconds.',
    }),
    /42 segundos/,
  );
  assert.match(authError({ code: 'user_not_found' }), /Não encontramos uma conta/);
  assert.doesNotMatch(authError({ code: 'invalid_credentials' }), /Não encontramos uma conta/);
  assert.match(authError({ code: 'email_exists' }), /já possui uma conta/);
  assert.equal(isRepeatedSignup({ session: null, user: { identities: [] } }), true);
  assert.equal(isRepeatedSignup({ session: null, user: { identities: [{ id: 'test' }] } }), false);
  assert.equal(isRepeatedSignup({ session: null, user: {} }), false);
  assert.equal(isRepeatedSignup({ session: {}, user: { identities: [] } }), false);
});

test('native auth restores the stored session and ignores an older read after a login event', async () => {
  for (const receiveLoginFirst of [false, true]) {
    const state = [];
    const effects = [];
    let index = 0;
    let onAuth;
    let onAppState;
    let resolveSession;
    const refresh = [];
    const stored = { user: { id: 'stored-user' } };
    const recent = { user: { id: 'recent-login' } };
    const auth = {
      onAuthStateChange(fn) {
        onAuth = fn;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      getSession: () =>
        new Promise((resolve) => {
          resolveSession = resolve;
        }),
      startAutoRefresh: () => refresh.push('start'),
      stopAutoRefresh: () => refresh.push('stop'),
    };
    const module = load('src/auth.ts', {
      react: {
        useState(initial) {
          const slot = index++;
          if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
          return [
            state[slot],
            (value) => {
              state[slot] = value;
            },
          ];
        },
        useEffect(fn) {
          effects.push(fn);
        },
      },
      'react-native': {
        Platform: { OS: 'android' },
        Linking: { getInitialURL: async () => null, addEventListener: () => ({ remove() {} }) },
        AppState: {
          currentState: 'active',
          addEventListener(event, fn) {
            onAppState = fn;
            return { remove() {} };
          },
        },
      },
      './supabase': { supabase: { auth }, authRedirect: () => 'exp://192.168.1.5:8081/--/auth' },
    });
    module.useAuth();
    const cleanup = effects[0]();
    if (receiveLoginFirst) onAuth('SIGNED_IN', recent);
    resolveSession({ data: { session: receiveLoginFirst ? null : stored }, error: null });
    await new Promise((resolve) => setImmediate(resolve));
    index = 0;
    const result = module.useAuth();
    assert.equal(result.session, receiveLoginFirst ? recent : stored);
    assert.equal(result.loading, false);
    onAppState('background');
    onAppState('active');
    assert.deepEqual(refresh, ['start', 'stop', 'start']);
    cleanup();
  }
});

test('notification failures explain native permissions and never blame the network', () => {
  const { notificationTestError } = load('src/notificationErrors.ts');
  assert.match(
    notificationTestError({ code: 'ERR_PERMISSION_DENIED' }).message,
    /permissão de notificações/,
  );
  assert.match(
    notificationTestError({ message: 'Caller needs SCHEDULE_EXACT_ALARM' }).message,
    /horário exato/,
  );
  assert.match(
    notificationTestError({ message: 'Native channel error' }).message,
    /agendar o alarme/,
  );
  assert.doesNotMatch(
    notificationTestError({ message: 'Native channel error' }).message,
    /conexão/,
  );
  assert.equal(
    notificationTestError({ message: 'Permita as notificações nas configurações do celular.' })
      .message,
    'Permita as notificações nas configurações do celular.',
  );
});

function notificationApi({
  allowed = true,
  canAskAgain = true,
  existing = [],
  channelError = null,
} = {}) {
  const scheduled = [];
  const canceled = [];
  const channels = [];
  const categories = [];
  const dismissed = [];
  let lastResponse = null;
  let incoming;
  let responding;
  let requested = 0;
  const api = {
    setNotificationHandler() {},
    setNotificationCategoryAsync: async (id, actions) => {
      categories.push({ id, actions });
      return { identifier: id, actions };
    },
    addNotificationReceivedListener: (callback) => {
      incoming = callback;
      return {
        remove() {
          incoming = null;
        },
      };
    },
    addNotificationResponseReceivedListener: (callback) => {
      responding = callback;
      return {
        remove() {
          responding = null;
        },
      };
    },
    getLastNotificationResponseAsync: async () => lastResponse,
    clearLastNotificationResponseAsync: async () => {
      lastResponse = null;
    },
    getPresentedNotificationsAsync: async () => [],
    dismissNotificationAsync: async (id) => {
      dismissed.push(id);
    },
    AndroidImportance: { HIGH: 4 },
    SchedulableTriggerInputTypes: { DAILY: 'daily', TIME_INTERVAL: 'timeInterval', DATE: 'date' },
    setNotificationChannelAsync: async (id, value) => {
      if (channelError) throw channelError;
      channels.push({ id, ...value });
    },
    getPermissionsAsync: async () => ({ granted: allowed, canAskAgain }),
    requestPermissionsAsync: async () => {
      requested++;
      return { granted: allowed };
    },
    getAllScheduledNotificationsAsync: async () => existing,
    cancelScheduledNotificationAsync: async (id) => {
      canceled.push(id);
      existing = existing.filter((n) => n.identifier !== id);
    },
    scheduleNotificationAsync: async (value) => {
      scheduled.push(value);
      const identifier = 'new-' + scheduled.length;
      existing.push({ identifier, ...value });
      return identifier;
    },
    cancelAllScheduledNotificationsAsync: async () => {
      canceled.push('all');
      existing = [];
    },
  };
  return {
    module: load('src/notifications.native.ts', {
      './doseReminderState': load('src/doseReminderState.ts', {
        '@react-native-async-storage/async-storage': {
          __esModule: true,
          default: (() => {
            const values = new Map();
            return {
              getItem: async (key) => values.get(key) ?? null,
              setItem: async (key, value) => values.set(key, value),
              getAllKeys: async () => [...values.keys()],
              multiRemove: async (keys) => keys.forEach((key) => values.delete(key)),
            };
          })(),
        },
      }),
      './notificationDriver': { notificationDriver: api, alarmAvailable: true },
      'react-native': { Platform: { OS: 'android' } },
    }),
    scheduled,
    canceled,
    channels,
    categories,
    dismissed,
    receive: (value) => incoming?.(value),
    respond: (value) => {
      lastResponse = value;
      responding?.(value);
    },
    pending: () => existing,
    requested: () => requested,
  };
}

test('notification test is real scheduling, scoped to account and replaces earlier tests', async () => {
  const mock = notificationApi({
    existing: [{ identifier: 'old-test', content: { data: { test: true } } }],
  });
  await mock.module.scheduleTestNotification('alice');
  assert.deepEqual(mock.canceled, ['old-test']);
  assert.equal(mock.scheduled.length, 1);
  assert.equal(mock.scheduled[0].trigger.seconds, 10);
  assert.equal(mock.scheduled[0].content.data.userId, 'alice');
  assert.equal(mock.scheduled[0].content.data.test, true);
  await mock.module.scheduleTestNotification('alice', undefined, 300);
  assert.equal(mock.scheduled.at(-1).trigger.seconds, 300);
  assert.equal(mock.pending().length, 1);
});

test('blocked notifications never report a scheduled test or repeatedly ask permission', async () => {
  const mock = notificationApi({ allowed: false, canAskAgain: false });
  assert.equal(await mock.module.notificationPermission(), 'denied');
  await assert.rejects(() => mock.module.scheduleTestNotification('alice'), /Permita/);
  assert.equal(mock.scheduled.length, 0);
  assert.equal(mock.requested(), 0);
});

test('missing Android channel provider uses the default channel but preserves permission checks', async () => {
  const channelError = new Error(
    'java.lang.NullPointerException: null cannot be cast to non-null type expo.modules.notifications.notifications.channels.NotificationsChannelsProvider',
  );
  const mock = notificationApi({ channelError });
  await mock.module.scheduleTestNotification('alice');
  assert.equal(mock.module.notificationChannelFallback(), true);
  assert.equal(mock.scheduled[0].trigger.channelId, undefined);
  assert.equal(mock.scheduled[0].trigger.seconds, 10);
  const fresh = notificationApi({ channelError });
  await fresh.module.syncNotifications('alice', [
    { id: 1, active: true, reminderEnabled: true, time: '08:00' },
  ]);
  assert.equal(fresh.scheduled[0].trigger.channelId, undefined);
  const denied = notificationApi({ channelError, allowed: false, canAskAgain: false });
  await assert.rejects(() => denied.module.scheduleTestNotification('alice'), /Permita/);
  assert.equal(denied.scheduled.length, 0);
  const other = notificationApi({ channelError: new Error('Unrelated native failure') });
  await assert.rejects(() => other.module.scheduleTestNotification('alice'), /Unrelated/);
  assert.equal(other.module.notificationChannelFallback(), false);
  assert.equal(other.scheduled.length, 0);
});

test('notification sync removes other accounts and preserves only own test and current daily reminder', async () => {
  const signature = JSON.stringify(load('src/reminderPreferences.ts').reminderDefaults);
  const mock = notificationApi({
    existing: [
      { identifier: 'own-test', content: { data: { userId: 'alice', test: true, signature } } },
      { identifier: 'other-test', content: { data: { userId: 'bob', test: true } } },
      {
        identifier: 'daily',
        content: {
          categoryIdentifier: 'MEDCARE_DOSE_V2',
          data: {
            userId: 'alice',
            medicationId: 1,
            time: '08:00',
            key: 'daily:1:08:00:' + signature,
          },
        },
      },
      {
        identifier: 'old-time',
        content: { data: { userId: 'alice', medicationId: 2, time: '09:00' } },
      },
    ],
  });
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

test('reminder events preserve the dose date across midnight and reject malformed data', () => {
  const { reminderEvent } = load('src/reminderEvents.ts');
  const delivered = new Date(2026, 10, 19, 23, 59).getTime();
  const data = { userId: 'alice', medicationId: 5 };
  assert.equal(reminderEvent('daily', data, delivered, 'DOSE_TAKEN').scheduledDate, '2026-11-19');
  const repeat = reminderEvent('repeat', { ...data, date: '2026-11-18' }, delivered, 'DOSE_SNOOZE');
  assert.equal(repeat.scheduledDate, '2026-11-18');
  assert.equal(repeat.action, 'snooze');
  assert.equal(reminderEvent('bad', { ...data, date: '2026-02-31' }, delivered), null);
  assert.equal(reminderEvent('bad', { ...data, medicationId: '5' }, delivered), null);
  assert.equal(
    reminderEvent('test', { userId: 'alice', test: true }, delivered).medicationId,
    null,
  );
});

test('reminder responses handle cold starts once and never cross accounts', async () => {
  const mock = notificationApi();
  const notification = {
    date: Date.now(),
    request: { identifier: 'alert', content: { data: { userId: 'alice', medicationId: 1 } } },
  };
  const response = { notification, actionIdentifier: 'DOSE_MISSED' };
  mock.respond(response);
  const events = [];
  const stop = mock.module.watchReminders('alice', (event) => events.push(event));
  await Promise.resolve();
  mock.respond(response);
  assert.equal(events.length, 1);
  assert.equal(events[0].action, 'missed');
  mock.receive({
    ...notification,
    request: { ...notification.request, content: { data: { userId: 'bob', medicationId: 1 } } },
  });
  assert.equal(events.length, 1);
  await mock.module.dismissReminder('alert');
  stop();
  mock.receive(notification);
  assert.equal(events.length, 1);
  mock.module.watchReminders('alice', (event) => events.push(event))();
  await Promise.resolve();
  assert.equal(events.length, 1);
});

test('daily, repeat, snooze and test notifications expose the same dose actions', async () => {
  const mock = notificationApi();
  const { reminderDefaults } = load('src/reminderPreferences.ts');
  const prefs = { ...reminderDefaults, repeat: true, interval: 5 };
  const meds = [{ id: 4, active: true, reminderEnabled: true, time: '23:59' }];
  await mock.module.syncNotifications('alice', meds, prefs);
  await mock.module.scheduleSnooze('alice', meds[0], prefs, '2026-11-19');
  await mock.module.scheduleTestNotification('alice', prefs);
  assert.ok(mock.scheduled.some((n) => n.content.data.repeat));
  assert.ok(mock.scheduled.every((n) => n.content.categoryIdentifier === 'MEDCARE_DOSE_V2'));
  const category = mock.categories.at(-1);
  assert.equal(category.actions.length, 3);
  assert.ok(category.actions.every((a) => a.options.opensAppToForeground));
  const snooze = mock.scheduled.find((n) => n.content.data.snoozed);
  assert.equal(snooze.content.data.date, '2026-11-19');
  assert.equal(snooze.trigger.seconds, 300);
});

test('snoozing cancels only that dose repeats and sync does not restore them during the snooze', async () => {
  const mock = notificationApi();
  const { reminderDefaults } = load('src/reminderPreferences.ts');
  const { localDate } = load('src/domain.ts');
  const date = localDate();
  const prefs = { ...reminderDefaults, repeat: true, interval: 5 };
  const meds = [
    { id: 1, active: true, reminderEnabled: true, time: '23:59' },
    { id: 2, active: true, reminderEnabled: true, time: '23:59' },
  ];
  await mock.module.syncNotifications('alice', meds, prefs);
  await mock.module.scheduleSnooze('alice', meds[0], prefs, date);
  await mock.module.syncNotifications('alice', meds, prefs);
  assert.equal(
    mock
      .pending()
      .some(
        (n) =>
          n.content.data.repeat &&
          n.content.data.medicationId === 1 &&
          n.content.data.date === date,
      ),
    false,
  );
  assert.ok(mock.pending().some((n) => n.content.data.repeat && n.content.data.medicationId === 2));
  assert.ok(
    mock.pending().some((n) => n.content.data.snoozed && n.content.data.medicationId === 1),
  );
  await mock.module.finishDoseReminder('alice', 1, date);
  assert.equal(
    mock.pending().some((n) => n.content.data.snoozed && n.content.data.medicationId === 1),
    false,
  );
  assert.equal(mock.pending().filter((n) => n.trigger.type === 'daily').length, 2);
});

test('repeat preferences validate input, preserve pause and bound the number of alerts', () => {
  const { readReminderPreferences, planRepeatAlerts, reminderDefaults } = load(
    'src/reminderPreferences.ts',
  );
  const invalid = readReminderPreferences({
    interval: -1,
    limit: 1000,
    enabled: false,
    sound: 'yes',
  });
  assert.equal(invalid.enabled, false);
  assert.equal(invalid.interval, 10);
  assert.equal(invalid.limit, 3);
  assert.equal(invalid.sound, true);
  const meds = [{ id: 1, time: '08:00', active: true, reminderEnabled: true }];
  const prefs = { ...reminderDefaults, repeat: true };
  const now = new Date(2026, 10, 15, 7, 0);
  const alerts = planRepeatAlerts(meds, [], prefs, now, 4);
  assert.equal(alerts.length, 4);
  assert.equal(new Date(alerts[0].at).getMinutes(), 10);
  assert.equal(new Date(alerts[2].at).getMinutes(), 30);
  assert.equal(alerts[3].scheduledDate, '2026-11-16');
  assert.equal(planRepeatAlerts(meds, [], { ...prefs, enabled: false }, now).length, 0);
  assert.equal(planRepeatAlerts(meds, [], { ...prefs, repeat: false }, now).length, 0);
});

test('repeat planning handles midnight and stops both taken and missed doses without losing tomorrow', () => {
  const { planRepeatAlerts, reminderDefaults } = load('src/reminderPreferences.ts');
  const prefs = { ...reminderDefaults, repeat: true };
  const meds = [{ id: 1, time: '23:50', active: true, reminderEnabled: true }];
  const now = new Date(2026, 10, 16, 0, 5);
  const first = planRepeatAlerts(meds, [], prefs, now)[0];
  assert.equal(first.scheduledDate, '2026-11-15');
  assert.equal(new Date(first.at).getMinutes(), 10);
  for (const status of ['taken', 'missed']) {
    const alerts = planRepeatAlerts(
      meds,
      [{ medicationId: 1, scheduledDate: '2026-11-15', status }],
      prefs,
      now,
    );
    assert.equal(
      alerts.some((a) => a.scheduledDate === '2026-11-15'),
      false,
    );
    assert.equal(
      alerts.some((a) => a.scheduledDate === '2026-11-16'),
      true,
    );
  }
});

test('native preferences reschedule sound, cancel completed repeats and pause without altering medications', async () => {
  const { reminderDefaults } = load('src/reminderPreferences.ts');
  const { localDate } = load('src/domain.ts');
  const prefs = { ...reminderDefaults, repeat: true, sound: false, vibration: false };
  const meds = [{ id: 1, active: true, reminderEnabled: true, time: '23:59' }];
  const mock = notificationApi();
  await mock.module.syncNotifications('alice', meds, prefs);
  const count = mock.scheduled.length;
  assert.ok(count > 1 && count <= 60);
  assert.equal(mock.channels.at(-1).sound, null);
  assert.equal(mock.channels.at(-1).enableVibrate, false);
  assert.equal(
    mock.scheduled.every((n) => n.content.sound === false),
    true,
  );
  await mock.module.syncNotifications('alice', meds, prefs);
  assert.equal(mock.scheduled.length, count);
  await mock.module.syncNotifications('alice', meds, prefs, [
    { medicationId: 1, scheduledDate: localDate(), status: 'taken' },
  ]);
  assert.equal(
    mock.pending().some((n) => n.content.data.repeat && n.content.data.date === localDate()),
    false,
  );
  assert.ok(mock.pending().some((n) => n.trigger.type === 'daily'));
  await mock.module.syncNotifications('alice', meds, { ...prefs, enabled: false });
  assert.equal(mock.pending().length, 0);
  assert.equal(meds[0].reminderEnabled, true);
  await mock.module.syncNotifications('alice', meds, reminderDefaults);
  assert.equal(mock.pending().length, 1);
  assert.equal(mock.channels.at(-1).sound, 'default');
  assert.equal(mock.channels.at(-1).enableVibrate, true);
});

test('invalid cache shape and SQLite failures do not crash offline startup', () => {
  const web = load(
    'src/database.ts',
    {},
    { localStorage: { getItem: () => '{"medications":null,"logs":{}}' } },
  );
  assert.equal(web.readCache('alice'), null);
  const native = load('src/database.native.ts', {
    'expo-sqlite': {
      openDatabaseSync: () => {
        throw new Error('Unavailable');
      },
    },
  });
  assert.equal(native.readCache('alice'), null);
});
