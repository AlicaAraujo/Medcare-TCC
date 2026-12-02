const { withAndroidManifest, withMainActivity, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = function withMedCareAlarms(config) {
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application[0];
    application.activity ??= [];
    if (!application.activity.some((item) => item.$['android:name'] === '.MedCareAlarmActivity'))
      application.activity.push({
        $: {
          'android:name': '.MedCareAlarmActivity',
          'android:exported': 'false',
          'android:launchMode': 'singleTask',
          'android:excludeFromRecents': 'true',
          'android:showWhenLocked': 'true',
          'android:turnScreenOn': 'true',
          'android:theme': '@style/AppTheme',
        },
      });
    return mod;
  });
  config = withMainActivity(config, (mod) => {
    if (mod.modResults.language !== 'kt')
      throw new Error('O alarme requer MainActivity em Kotlin.');
    mod.modResults.contents = mod.modResults.contents.replace(
      /(?<!open )class MainActivity/,
      'open class MainActivity',
    );
    return mod;
  });
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      // Room instancia os bancos do WorkManager por reflexão; R8 deve preservar o construtor.
      const proguardPath = path.join(mod.modRequest.platformProjectRoot, 'app/proguard-rules.pro');
      const roomRule = '-keep class * extends androidx.room.RoomDatabase { void <init>(); }';
      const proguard = await fs.readFile(proguardPath, 'utf8');
      if (!proguard.includes(roomRule))
        await fs.appendFile(
          proguardPath,
          `\n# MedCare: bancos Room usados pelo agendador de alarmes.\n${roomRule}\n`,
        );
      const packageName = mod.android.package;
      const directory = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...packageName.split('.'),
      );
      await fs.mkdir(directory, { recursive: true });
      // Uma tela separada impede expor perfil e navegação por cima da tela bloqueada.
      await fs.writeFile(
        path.join(directory, 'MedCareAlarmActivity.kt'),
        `package ${packageName}\n\nclass MedCareAlarmActivity : MainActivity() {\n  override fun getMainComponentName(): String = "MedCareAlarm"\n  override fun invokeDefaultOnBackPressed() { finish() }\n}\n`,
      );
      return mod;
    },
  ]);
};
