package com.softdailyplanner.personal

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import org.json.JSONObject

// The widget renders cached data, never reads credentials or writes task records.
class SoftDailyPlannerWidgetModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "SoftDailyPlannerWidget"

  @ReactMethod fun updateToday(snapshot: String, promise: Promise) {
    try {
      context.getSharedPreferences("lightmanager_widget", Context.MODE_PRIVATE)
        .edit().putString("agenda", snapshot).apply()
      SoftDailyPlannerTodayWidget.refresh(context)
      promise.resolve(true)
    } catch (ex: Exception) { promise.reject("WIDGET_WRITE_FAILED", ex) }
  }
}

class SoftDailyPlannerWidgetPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(SoftDailyPlannerWidgetModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class SoftDailyPlannerTodayWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = refresh(context)
  override fun onEnabled(context: Context) = refresh(context)
  override fun onDisabled(context: Context) {
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    alarms.cancel(alarm(context, ACTION_NEXT_DAY, 31))
    alarms.cancel(alarm(context, ACTION_BOUNDARY, 32))
  }
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = refresh(context)
  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action in listOf(ACTION_NEXT_DAY, ACTION_BOUNDARY, Intent.ACTION_BOOT_COMPLETED,
        Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED)) refresh(context)
  }

  companion object {
    const val ACTION_NEXT_DAY = "com.softdailyplanner.personal.WIDGET_NEXT_DAY"
    const val ACTION_BOUNDARY = "com.softdailyplanner.personal.WIDGET_BOUNDARY"
    private fun widgetIds(context: Context): IntArray = AppWidgetManager.getInstance(context)
      .getAppWidgetIds(ComponentName(context, SoftDailyPlannerTodayWidget::class.java))
    private fun alarm(context: Context, action: String, request: Int): PendingIntent = PendingIntent.getBroadcast(
      context, request, Intent(context, SoftDailyPlannerTodayWidget::class.java).setAction(action),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    private fun scheduleTomorrow(context: Context) {
      val next = Calendar.getInstance().apply {
        add(Calendar.DAY_OF_YEAR, 1)
        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 1); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
      }
      // Inexact alarms need no special permission. Doze may delay the refresh.
      (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setWindow(
        AlarmManager.RTC_WAKEUP, next.timeInMillis, 600_000L, alarm(context, ACTION_NEXT_DAY, 31))
    }

    @Suppress("DEPRECATION")
    fun refresh(context: Context) {
      val ids = widgetIds(context)
      if (ids.isEmpty()) return
      val manager = AppWidgetManager.getInstance(context)
      val agenda = WidgetAgenda.read(context)
      for (id in ids) {
        val adapter = Intent(context, SoftDailyPlannerWidgetService::class.java)
          .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
        adapter.data = android.net.Uri.parse("softdailyplanner://today-widget/$id")
        val view = RemoteViews(context.packageName, R.layout.softdailyplanner_today_widget)
        view.setTextViewText(R.id.widget_title,
          SimpleDateFormat("EEE, d MMM", Locale.getDefault()).format(Date(agenda.now)))
        view.setTextViewText(R.id.widget_empty,
          if (agenda.valid) "No remaining activities today" else "Open SoftDailyPlanner to refresh")
        view.setRemoteAdapter(R.id.widget_list, adapter)
        view.setEmptyView(R.id.widget_list, R.id.widget_empty)
        manager.updateAppWidget(id, view)
      }
      manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list)
      scheduleTomorrow(context)
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val pending = alarm(context, ACTION_BOUNDARY, 32)
      alarms.cancel(pending)
      val boundary = agenda.rows.flatMap {
        listOf(it.optLong("bufferStart"), it.optLong("start"), it.optLong("end"), it.optLong("expiresAt"))
      }.filter { it > agenda.now }.minOrNull()
      if (boundary != null) alarms.setWindow(AlarmManager.RTC, boundary, 600_000L, pending)
    }
  }
}

private data class WidgetAgenda(val now: Long, val day: String, val valid: Boolean, val rows: List<JSONObject>) {
  companion object {
    fun read(context: Context): WidgetAgenda {
      val prefs = context.getSharedPreferences("lightmanager_widget", Context.MODE_PRIVATE)
      val snapshot = runCatching { JSONObject(prefs.getString("agenda", "{}") ?: "{}") }
        .getOrDefault(JSONObject())
      val now = System.currentTimeMillis()
      val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))
      val generated = snapshot.optLong("generatedAt")
      val zone = snapshot.optString("timeZone")
      val valid = snapshot.optInt("version") == 4 && generated > 0 && generated <= now + 60_000L &&
        snapshot.optString("through") >= today &&
        zone.isNotBlank() && TimeZone.getTimeZone(zone).hasSameRules(TimeZone.getDefault())
      val array = if (valid) snapshot.optJSONObject("days")?.optJSONArray(today) else null
      val rows = if (array == null) emptyList() else (0 until array.length()).mapNotNull { array.optJSONObject(it) }
        .filter { it.optLong("end") > now && it.optLong("expiresAt", Long.MAX_VALUE) > now }
        .sortedWith(compareBy<JSONObject> { it.optLong("bufferStart") }.thenBy { it.optString("id") })
      return WidgetAgenda(now, today, valid, rows)
    }
  }
}

class SoftDailyPlannerWidgetService : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = AgendaFactory(applicationContext)
}

private class AgendaFactory(private val context: Context) : RemoteViewsService.RemoteViewsFactory {
  private var agenda = WidgetAgenda.read(context)
  override fun onCreate() = Unit
  override fun onDataSetChanged() { agenda = WidgetAgenda.read(context) }
  override fun onDestroy() = Unit
  override fun getCount() = agenda.rows.size
  override fun getViewTypeCount() = 1
  override fun hasStableIds() = false
  override fun getItemId(position: Int) = position.toLong()
  override fun getLoadingView(): RemoteViews? = null

  private fun timeLabel(value: Long): String {
    val date = Date(value)
    val sameDay = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(date) == agenda.day
    return SimpleDateFormat(if (sameDay) "HH:mm" else "d MMM HH:mm", Locale.getDefault()).format(date)
  }

  override fun getViewAt(position: Int): RemoteViews? {
    val row = agenda.rows.getOrNull(position) ?: return null
    val start = row.optLong("start")
    val buffer = row.optLong("bufferStart")
    val times = if (row.optBoolean("allDay")) "All day" else {
      val range = timeLabel(start) + " – " + timeLabel(row.optLong("end"))
      when {
        agenda.now >= start -> "Current · " + range
        buffer < start && agenda.now >= buffer -> "Buffer · " + range
        buffer < start -> timeLabel(buffer) + " buffer · " + range
        else -> range
      }
    }
    return RemoteViews(context.packageName, R.layout.softdailyplanner_widget_row).apply {
      setTextViewText(R.id.widget_row_time, times)
      setTextViewText(R.id.widget_row_title, row.optString("title"))
    }
  }
}
