package expo.modules.taahudalarm

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

/**
 * The JS face of the prayer alarms: `modules/taahud-alarm/index.ts`.
 *
 * Entries cross as JSON strings — the planner on the JS side is pure and
 * tested, and this side only stores, arms and plays what it is given.
 */
/**
 * The alarm channel can still pop up and show full screen: it has not been
 * turned down below High or switched off. Not made yet counts as fine — it is
 * made at High on the first ring.
 */
private fun wakeChannelOk(nm: NotificationManager): Boolean {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
  val ch = nm.getNotificationChannel(AlarmService.CHANNEL_WAKE) ?: return true
  return ch.importance >= NotificationManager.IMPORTANCE_HIGH
}

class TaahudAlarmModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("no context")

  override fun definition() = ModuleDefinition {
    Name("TaahudAlarm")

    AsyncFunction("setSchedule") { json: String ->
      val arr = JSONArray(json)
      val entries = (0 until arr.length()).map { AlarmEntry(arr.getJSONObject(it)) }
      AlarmScheduler.setSchedule(context, entries)
    }

    /** The reminders, shown as cards. Leaves the prayer alarms alone. */
    AsyncFunction("setCards") { json: String ->
      val arr = JSONArray(json)
      AlarmScheduler.setSchedule(context, (0 until arr.length()).map { AlarmEntry(arr.getJSONObject(it)) }, cards = true)
    }

    /** Where a tapped card wants the app to go, once. */
    AsyncFunction("takeOpen") { AlarmStore.takeOpen(context) }

    AsyncFunction("scheduled") {
      val out = JSONArray()
      AlarmStore.entries(context).sortedBy { it.at }.forEach {
        out.put(JSONObject().put("id", it.id).put("at", it.at).put("kind", it.kind))
      }
      out.toString()
    }

    AsyncFunction("firedLog") { AlarmStore.logJson(context) }

    /** Rings `entry` a few seconds from now, exactly as the real one will. */
    AsyncFunction("test") { json: String ->
      val e = AlarmEntry(JSONObject(json))
      val test = e.copy(id = "test:${System.currentTimeMillis()}", at = System.currentTimeMillis() + 5_000L)
      AlarmStore.put(context, test)
      AlarmScheduler.arm(context, test)
    }

    AsyncFunction("status") {
      val ctx = context
      val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
      val audio = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      JSONObject()
        .put("exact", Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms())
        .put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent())
        .put("battery", pm.isIgnoringBatteryOptimizations(ctx.packageName))
        .put("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled())
        .put("alarmVolume", audio.getStreamVolume(AudioManager.STREAM_ALARM))
        .put("alarmVolumeMax", audio.getStreamMaxVolume(AudioManager.STREAM_ALARM))
        // Needed to bring the alarm screen up over an app in use (AlarmService.play).
        .put("overlay", Settings.canDrawOverlays(ctx))
        .put("channelOk", wakeChannelOk(nm))
        .toString()
    }

    /** Opens the Android setting that fixes one line of `status`. */
    AsyncFunction("openSettings") { which: String ->
      val ctx = context
      val pkg = Uri.parse("package:${ctx.packageName}")
      val intent = when {
        which == "exact" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
          Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg)
        which == "fullScreen" && Build.VERSION.SDK_INT >= 34 ->
          Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg)
        which == "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)
        which == "overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg)
        which == "channel" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O -> {
          // Made first, so there is a channel page to open before the first alarm has rung.
          if (NotificationManagerCompat.from(ctx).getNotificationChannel(AlarmService.CHANNEL_WAKE) == null) {
            AlarmService.ensureChannel(ctx, true, "Prayer alarms")
          }
          Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
            .putExtra(Settings.EXTRA_CHANNEL_ID, AlarmService.CHANNEL_WAKE)
        }
        which == "notifications" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ->
          Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
        else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
      }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        ctx.startActivity(intent)
      } catch (e: Exception) {
        ctx.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    /** Silences whatever is ringing now. */
    AsyncFunction("stopNow") {
      context.startService(Intent(context, AlarmService::class.java).setAction(AlarmService.ACTION_STOP))
    }
  }
}
