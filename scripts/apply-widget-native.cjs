// Update the existing Android project without a clean prebuild or changes to signing.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
const pkg = config.expo.android.package;
const main = path.join(root, 'android', 'app', 'src', 'main');
const target = path.join(main, 'java', ...pkg.split('.'), 'SoftDailyPlannerWidget.kt');
const manifestPath = path.join(main, 'AndroidManifest.xml');
if (!fs.existsSync(target) || !fs.existsSync(manifestPath)) {
  console.error('Native Widget/Manifest missing; run Expo prebuild on the Android project first.');
  process.exit(1);
}
const template = fs.readFileSync(path.join(root, 'widget-native', 'SoftDailyPlannerWidget.kt.tpl'), 'utf8');
fs.writeFileSync(target, template.replaceAll('{{PACKAGE}}', pkg));

// Copy all widget resources alongside the Kotlin source.
for (const [name, folder] of [
  ['softdailyplanner_today_widget.xml', 'layout'],
  ['softdailyplanner_widget_row.xml', 'layout'],
  ['softdailyplanner_today_widget_info.xml', 'xml'],
  ['softdailyplanner_widget_styles.xml', 'values'],
]) {
  const destination = path.join(main, 'res', folder);
  fs.mkdirSync(destination, { recursive: true });
  fs.copyFileSync(path.join(root, 'widget-native', name), path.join(destination, name));
}


// Register reboot and clock-change broadcasts to reschedule daily refreshes.
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('android.permission.RECEIVE_BOOT_COMPLETED')) {
  manifest = manifest.replace(/<application\b/, '  <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />\n  <application');
}
if (!manifest.includes('SoftDailyPlannerWidgetService')) {
  manifest = manifest.replace('</application>',
    '  <service android:name=".SoftDailyPlannerWidgetService" android:permission="android.permission.BIND_REMOTEVIEWS" android:exported="false" />\n  </application>');
}
const receiver = /<receiver\b[^>]*android:name="(?:[^"<>]*\.)?SoftDailyPlannerTodayWidget"[^>]*>[\s\S]*?<\/receiver>/;
const match = manifest.match(receiver);
if (!match) throw new Error('Widget receiver missing from AndroidManifest.xml; cannot safely patch.');
let section = match[0];
for (const action of ['android.intent.action.BOOT_COMPLETED', 'android.intent.action.TIME_SET',
  'android.intent.action.TIMEZONE_CHANGED']) {
  if (!section.includes(action)) section = section.replace('</receiver>',
    `  <intent-filter><action android:name="${action}" /></intent-filter>\n    </receiver>`);
}
manifest = manifest.replace(receiver, section);
fs.writeFileSync(manifestPath, manifest);

const gradle = path.join(root, 'android', 'app', 'build.gradle');
if (fs.existsSync(gradle)) {
  const old = fs.readFileSync(gradle, 'utf8');
  const next = old.replace(/(\bversionCode\s+)\d+/, (_, prefix) => prefix + config.expo.android.versionCode)
    .replace(/(\bversionName\s+")[^"]*(")/, '$1' + config.expo.extra.androidVersionName + '$2');
  if (next !== old) fs.writeFileSync(gradle, next);
}
console.log('Widget source, resources, broadcast receiver and app version updated. Rebuild Android APK.');
