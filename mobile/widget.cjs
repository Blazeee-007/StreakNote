const {
  withAndroidManifest,
  withMainApplication,
  withDangerousMod,
} = require('expo/config-plugins')
const fs = require('fs'),
  path = require('path')
module.exports = function widget(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application[0]
    app.receiver = (app.receiver || []).filter((x) => x.$['android:name'] !== '.TodayWidget')
    app.receiver.push({
      $: {
        'android:name': '.TodayWidget',
        'android:exported': 'false',
        'android:label': 'StreakNote Today',
      },
      'intent-filter': [
        { action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.appwidget.provider',
            'android:resource': '@xml/streak_widget',
          },
        },
      ],
    })
    return mod
  })
  config = withMainApplication(config, (mod) => {
    const s = mod.modResults.contents
    if (!s.includes('add(TodayPackage())'))
      mod.modResults.contents = s.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n              add(TodayPackage())',
      )
    return mod
  })
  return withDangerousMod(config, [
    'android',
    async (mod) => {
      const base = path.join(mod.modRequest.platformProjectRoot, 'app/src/main')
      function write(p, data) {
        const file = path.join(base, p)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, data)
      }
      write(
        'java/app/streaknote/mobile/TodayWidget.kt',
        fs.readFileSync(path.join(__dirname, 'TodayWidget.kt')),
      )
      write(
        'res/xml/streak_widget.xml',
        '<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android" android:minWidth="160dp" android:minHeight="68dp" android:resizeMode="horizontal|vertical" android:initialLayout="@layout/streak_today" android:updatePeriodMillis="1800000" android:widgetCategory="home_screen"/>',
      )
      write(
        'res/layout/streak_today.xml',
        '<TextView xmlns:android="http://schemas.android.com/apk/res/android" android:id="@+id/todaySummary" android:layout_width="match_parent" android:layout_height="match_parent" android:background="#103F35" android:textColor="#EEFFF4" android:textSize="16sp" android:padding="16dp" android:gravity="center_vertical" android:text="StreakNote"/>',
      )
      return mod
    },
  ])
}
