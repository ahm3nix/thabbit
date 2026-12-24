package expo.modules.taahudalarm

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat

/**
 * A reminder shown as a card, the way the Fajr alarm and its du'a are — "every
 * notification comes as a card" (2026-12-22). The notification comes too, on
 * the reminder's own channel, which is what speaks; the card is over it.
 */
object CardNotice {
  fun show(context: Context, entry: AlarmEntry) {
    AlarmStore.remove(context, entry.id)
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    var channel = entry.channel
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && (channel.isEmpty() || nm.getNotificationChannel(channel) == null)) {
      AlarmService.ensureChannel(context, false, entry.title)
      channel = AlarmService.CHANNEL_PRAYER
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val code = entry.id.hashCode()
    val icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    val builder = NotificationCompat.Builder(context, channel)
      .setSmallIcon(if (icon != 0) icon else android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle(entry.title)
      .setContentText(entry.body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(entry.body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
      .setContentIntent(PendingIntent.getActivity(context, code, screen(context, entry, "open"), flags))
    val free = canCover(context)
    if (free) builder.setFullScreenIntent(PendingIntent.getActivity(context, code + 1, screen(context, entry, "card"), flags), true)
    try {
      nm.notify(notificationId(entry), builder.build())
    } catch (_: Exception) {
    }
    if (free) open(context, entry)
  }

  /** Brings the card up over whatever is open, where Android allows it. */
  fun open(context: Context, entry: AlarmEntry) {
    if (!Settings.canDrawOverlays(context)) return
    try {
      context.startActivity(screen(context, entry, "card"))
    } catch (_: Exception) {
      // The full-screen intent on the notification is still there.
    }
  }

  /** Not over a ringing alarm, its sum or its du'a, and not over a phone call. */
  fun canCover(context: Context): Boolean {
    val ringing = AlarmService.current
    if (ringing != null && (ringing.kind == "alarm" || ringing.kind == "check")) return false
    if (AlarmActivity.live?.busy == true) return false
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    return audio.mode != AudioManager.MODE_IN_CALL && audio.mode != AudioManager.MODE_IN_COMMUNICATION
  }

  fun notificationId(entry: AlarmEntry): Int = entry.id.substringBefore('@').hashCode()

  fun screen(context: Context, entry: AlarmEntry, mode: String): Intent =
    Intent(context, AlarmActivity::class.java)
      .putExtra(AlarmService.EXTRA_ENTRY, entry.json.toString())
      .putExtra("mode", mode)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
}
