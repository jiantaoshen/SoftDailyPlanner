const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const widget = read('widget-native/SoftDailyPlannerWidget.kt.tpl');
const layout = read('widget-native/softdailyplanner_today_widget.xml');
const plugin = read('plugins/withSoftDailyPlannerWidget.js');

// Guard the read-only widget and its offline refresh hooks.
assert(!widget.includes('setOnClickPendingIntent'));
assert(!layout.includes('widget_add'));
assert(widget.includes('scheduleTomorrow(context)'));
assert(widget.includes('ACTION_BOOT_COMPLETED'));
assert(plugin.includes('RECEIVE_BOOT_COMPLETED'));

// The checked-in Android project must match its widget templates.
const { expo } = JSON.parse(read('app.json'));
const packageName = expo.android.package;
const gradle = read('android/app/build.gradle');
assert.equal(gradle.match(/\bnamespace\s+'([^']+)'/)?.[1], packageName);
assert.equal(gradle.match(/\bapplicationId\s+'([^']+)'/)?.[1], packageName);
assert.equal(Number(gradle.match(/\bversionCode\s+(\d+)/)?.[1]), expo.android.versionCode);
assert.equal(gradle.match(/\bversionName\s+"([^"]+)"/)?.[1], expo.extra.androidVersionName);
const main = 'android/app/src/main';
assert.equal(read(`${main}/java/${packageName.replaceAll('.', '/')}/SoftDailyPlannerWidget.kt`).replace(/\r\n/g, '\n'), widget.replaceAll('{{PACKAGE}}', packageName).replace(/\r\n/g, '\n'));
for (const [name, folder] of [
  ['softdailyplanner_today_widget.xml', 'layout'],
  ['softdailyplanner_widget_row.xml', 'layout'],
  ['softdailyplanner_today_widget_info.xml', 'xml'],
  ['softdailyplanner_widget_styles.xml', 'values'],
]) {
  assert.equal(read(`${main}/res/${folder}/${name}`).replace(/\r\n/g, '\n'), read(`widget-native/${name}`).replace(/\r\n/g, '\n'));
}


assert(widget.includes('ACTION_BOUNDARY'));
assert(widget.includes('AlarmManager.RTC, boundary'));
assert(widget.includes('snapshot.optInt("version") == 4'));
assert(widget.includes('optJSONArray(today)'));
assert(widget.includes('it.optLong("end") > now'));
assert(widget.includes('onAppWidgetOptionsChanged'));
assert(widget.includes('notifyAppWidgetViewDataChanged'));
assert(widget.includes('RemoteViewsService'));
assert(layout.includes('<ListView'));
assert(read(main + '/AndroidManifest.xml').includes('android.permission.BIND_REMOTEVIEWS'));
assert(plugin.includes('android.permission.BIND_REMOTEVIEWS'));
const row = read('widget-native/softdailyplanner_widget_row.xml');
for (const match of widget.matchAll(/R\.id\.(\w+)/g)) {
  assert((layout + row).includes('@+id/' + match[1] + '"'));
}
