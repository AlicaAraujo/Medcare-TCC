const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, dependencies) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    Date,
    console,
    require: (name) => {
      assert.ok(Object.hasOwn(dependencies, name), `Unexpected native import: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}
function fixture({ exact = true } = {}) {
  const scheduled = [],
    removed = [],
    storage = new Map();
  let background, foreground;
  const displayed = [];
  const nf = {
    onBackgroundEvent(cb) {
      background = cb;
    },
    onForegroundEvent(cb) {
      foreground = cb;
    },
    getNotificationSettings: async () => ({
      authorizationStatus: 1,
      android: { alarm: exact ? 1 : 0 },
    }),
    createTriggerNotification: async (notification, trigger) => {
      scheduled.push({ notification, trigger });
      return 'alarm';
    },
    getDisplayedNotifications: async () => displayed,
    cancelDisplayedNotification: async (id) => removed.push(['displayed', id]),
    cancelTriggerNotification: async (id) => removed.push(['trigger', id]),
    getInitialNotification: async () => null,
  };
  const state = { currentState: 'active', addEventListener() {} };
  const module = load('src/androidAlarms.ts', {
    './doseReminderSync': { syncExpiredDoses: async () => false },
    './doseReminderState': { readDoseReminder: async () => null },
    './reminderLifecycle': { reminderDismissed() {} },
    './domain': { localDate: () => new Date().toLocaleDateString('en-CA') },
    '@notifee/react-native': {
      __esModule: true,
      default: nf,
      AlarmType: { SET_ALARM_CLOCK: 4 },
      AndroidCategory: { ALARM: 'alarm' },
      AndroidImportance: { HIGH: 4 },
      AndroidNotificationSetting: { ENABLED: 1 },
      AndroidVisibility: { PUBLIC: 1 },
      AuthorizationStatus: { AUTHORIZED: 1 },
      EventType: { DELIVERED: 3, PRESS: 1, ACTION_PRESS: 2, DISMISSED: 0 },
      RepeatFrequency: { DAILY: 1 },
      TriggerType: { TIMESTAMP: 0 },
    },
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async (key) => storage.get(key) ?? null,
        setItem: async (key, value) => storage.set(key, value),
        removeItem: async (key) => storage.delete(key),
      },
    },
    'react-native': { AppState: state },
  });
  return {
    api: module.androidNotifications,
    scheduled,
    removed,
    storage,
    state,
    displayed,
    background: (...args) => background(...args),
    foreground: (...args) => foreground(...args),
  };
}
const request = (trigger) => ({
  content: { title: 'Teste', sound: 'default', data: { userId: 'alice', test: true } },
  trigger,
});

test('Android test and snooze use exact alarm clock triggers, looping sound and a separate alarm screen', async () => {
  const f = fixture();
  await f.api.setNotificationCategoryAsync('dose', [
    { identifier: 'DOSE_SNOOZE', buttonTitle: 'Adiar 5 min' },
  ]);
  const before = Date.now();
  await f.api.scheduleNotificationAsync(
    request({ type: 'timeInterval', seconds: 300, channelId: 'alarm-channel' }),
  );
  const { notification, trigger } = f.scheduled[0];
  assert.equal(trigger.alarmManager.type, 4);
  assert.ok(trigger.timestamp >= before + 300000 && trigger.timestamp <= Date.now() + 300000);
  assert.equal(notification.android.loopSound, true);
  assert.equal(notification.android.category, 'alarm');
  assert.equal(
    notification.android.fullScreenAction.launchActivity,
    'br.uesc.medcare.MedCareAlarmActivity',
  );
  assert.equal(notification.android.actions[0].pressAction.id, 'DOSE_SNOOZE');
  assert.equal(notification.android.autoCancel, false);
  assert.equal(notification.android.timeoutAfter, 120000);
});
test('a past daily time schedules tomorrow and silence remains silent', async () => {
  const f = fixture();
  const r = request({ type: 'daily', hour: 0, minute: 0, channelId: 'silent' });
  r.content.sound = false;
  await f.api.scheduleNotificationAsync(r);
  const result = f.scheduled[0];
  assert.ok(result.trigger.timestamp > Date.now());
  assert.equal(new Date(result.trigger.timestamp).getHours(), 0);
  assert.equal(result.trigger.repeatFrequency, 1);
  assert.equal(result.notification.android.loopSound, false);
});
test('notification permission does not bypass denied exact-alarm permission', async () => {
  const f = fixture({ exact: false });
  await assert.rejects(
    f.api.scheduleNotificationAsync(request({ type: 'timeInterval', seconds: 10 })),
    /SCHEDULE_EXACT_ALARM/,
  );
  assert.equal(f.scheduled.length, 0);
});
test('daily alarm edited after completion begins tomorrow instead of ringing again today', async () => {
  const f = fixture();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(23, 59, 0, 0);
  const r = request({ type: 'daily', hour: 23, minute: 59, channelId: 'alarm' });
  r.content.data.notBefore = tomorrow.getTime();
  await f.api.scheduleNotificationAsync(r);
  assert.equal(f.scheduled[0].trigger.timestamp, tomorrow.getTime());
  assert.equal(f.scheduled[0].trigger.repeatFrequency, 1);
});
test('closing a ringing alarm preserves its future daily trigger', async () => {
  const f = fixture();
  f.storage.set('@medcare/alarm-event/daily', '{}');
  await f.api.dismissNotificationAsync('daily');
  assert.deepEqual(f.removed, [['displayed', 'daily']]);
  assert.equal(f.storage.size, 0);
});
test('background delivery is restored with the original date and selected action', async () => {
  const f = fixture();
  f.state.currentState = 'background';
  const notification = {
    id: 'dose',
    data: { medcareContent: JSON.stringify(request({}).content) },
  };
  await f.background({ type: 3, detail: { notification } });
  const stored = JSON.parse(f.storage.get('@medcare/alarm-event/dose'));
  await f.background({ type: 2, detail: { notification, pressAction: { id: 'DOSE_TAKEN' } } });
  f.displayed.push({ notification });
  const [restored] = await f.api.getPresentedNotificationsAsync();
  assert.equal(restored.date, stored.date);
  assert.equal(restored.actionIdentifier, 'DOSE_TAKEN');
  assert.equal(restored.request.content.data.userId, 'alice');
});
test('Expo Go reports the missing alarm build without importing absent native libraries', async () => {
  const driver = load('src/notificationDriver.ts', {
    'react-native': { Platform: { OS: 'android' }, NativeModules: {}, Linking: {} },
  });
  assert.equal(driver.alarmAvailable, false);
  assert.equal(await driver.alarmPermission(), 'unavailable');
  assert.throws(() => driver.notificationDriver.scheduleNotificationAsync({}), /Expo Go/);
});
