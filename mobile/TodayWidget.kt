package app.streaknote.mobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class TodayWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val state = context.getSharedPreferences("today_counts", Context.MODE_PRIVATE)
        val day = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        val text = if (state.getString("day", "") == day) state.getString("summary", "") else "Open for today's progress"
        val view = RemoteViews(context.packageName, R.layout.streak_today)
        view.setTextViewText(R.id.todaySummary, "StreakNote\n$text")
        val intent = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
        view.setOnClickPendingIntent(R.id.todaySummary, PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        ids.forEach { manager.updateAppWidget(it, view) }
    }
}
class TodayBridge(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "StreakToday"
    @ReactMethod
    fun publish(day: String, summary: String) {
        ctx.getSharedPreferences("today_counts", Context.MODE_PRIVATE).edit()
            .putString("day", day).putString("summary", summary).apply()
        val manager = AppWidgetManager.getInstance(ctx)
        TodayWidget().onUpdate(ctx, manager, manager.getAppWidgetIds(ComponentName(ctx, TodayWidget::class.java)))
    }
}
class TodayPackage : ReactPackage {
    override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> = listOf(TodayBridge(ctx))
    override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
