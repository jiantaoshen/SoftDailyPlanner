// Config-plugin: generated with `npx expo prebuild --platform android`.
// No manual edits to android/ are required. Never run prebuild --clean over
// uncommitted native changes. Build releases from the checked-in Android project.
const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');
module.exports = function withSoftDailyPlannerWidget(config) {
  const pkg = config.android?.package;
  if (!pkg) throw new Error('android.package is required for the widget');
  const versionName = config.extra.androidVersionName;
  config = withAppBuildGradle(config, cfg => {
    cfg.modResults.contents = cfg.modResults.contents.replace(
      /(\bversionName\s+")[^"]*(")/, (_, prefix, suffix) => prefix + versionName + suffix,
    );
    return cfg;
  });
  config = withAndroidManifest(config, cfg => {
    const manifest = cfg.modResults.manifest;
    // The refresh alarm is scheduled again after the device restarts.
    manifest['uses-permission'] ??= [];
    if (!manifest['uses-permission'].some(p => p.$?.['android:name'] === 'android.permission.RECEIVE_BOOT_COMPLETED')) {
      manifest['uses-permission'].push({ $: { 'android:name': 'android.permission.RECEIVE_BOOT_COMPLETED' } });
    }
    const application = manifest.application[0];
    application.service ??= [];
    const service = pkg + '.SoftDailyPlannerWidgetService';
    if (!application.service.some(entry => entry.$?.['android:name'] === service ||
        entry.$?.['android:name'] === '.SoftDailyPlannerWidgetService')) {
      application.service.push({ $: {
        'android:name': service,
        'android:permission': 'android.permission.BIND_REMOTEVIEWS',
        'android:exported': 'false',
      } });
    }
    application.receiver ??= [];
    let widget = application.receiver.find(r => r.$?.['android:name'] === `${pkg}.SoftDailyPlannerTodayWidget`);
    if (!widget) {
      widget = {        
$: { 'android:name': `${pkg}.SoftDailyPlannerTodayWidget`, 'android:exported': 'true' },
        'intent-filter': [], 'meta-data': [{          
$: {            
'android:name': 'android.appwidget.provider',
            'android:resource': '@xml/softdailyplanner_today_widget_info'          
}        
}]      
};
      application.receiver.push(widget);
    }
    widget['intent-filter'] ??= [];
    const actions = widget['intent-filter'].flatMap(f => (f.action || []).map(a => a.$?.['android:name']));
    for (const name of ['android.appwidget.action.APPWIDGET_UPDATE',
      'android.intent.action.BOOT_COMPLETED', 'android.intent.action.TIME_SET',
      'android.intent.action.TIMEZONE_CHANGED']) {
      if (!actions.includes(name)) widget['intent-filter'].push({ action: [{ $: { 'android:name': name } }] });
    }
    return cfg;
  });
  return withDangerousMod(config, ['android', async cfg => {
    const root = cfg.modRequest.platformProjectRoot;
    const main = path.join(root, 'app', 'src', 'main');
    const source = path.join(__dirname, '..', 'widget-native');
    const copy = (from, to) => {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(source, from), to);
    };
    const src = fs.readFileSync(path.join(source, 'SoftDailyPlannerWidget.kt.tpl'), 'utf8').replaceAll('{{PACKAGE}}', pkg);
    const folder = path.join(main, 'java', ...pkg.split('.'));
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'SoftDailyPlannerWidget.kt'), src);
    copy('softdailyplanner_today_widget.xml', path.join(main, 'res', 'layout', 'softdailyplanner_today_widget.xml'));
    copy('softdailyplanner_widget_row.xml', path.join(main, 'res', 'layout', 'softdailyplanner_widget_row.xml'));
    copy('softdailyplanner_today_widget_info.xml', path.join(main, 'res', 'xml', 'softdailyplanner_today_widget_info.xml'));
    copy('softdailyplanner_widget_styles.xml', path.join(main, 'res', 'values', 'softdailyplanner_widget_styles.xml'));
    const appPath = path.join(folder, 'MainApplication.kt');
    if (!fs.existsSync(appPath)) throw new Error(`Widget plugin needs Kotlin MainApplication.kt at ${appPath}`);
    let app = fs.readFileSync(appPath, 'utf8');
    if (!app.includes('SoftDailyPlannerWidgetPackage()')) {
      const pattern = /PackageList\(this\)\.packages\.apply\s*\{/;
      if (!pattern.test(app)) throw new Error('Cannot safely register WidgetPackage: Expo MainApplication template changed');
      app = app.replace(pattern, match => match + '\n              add(SoftDailyPlannerWidgetPackage())');
      fs.writeFileSync(appPath, app);
    }
    return cfg;
  }]);
};
