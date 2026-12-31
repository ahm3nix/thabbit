package expo.modules.taahudalarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.content.ContextCompat

/**
 * Prayer alarms on Android's alarm clock.
 *
 * **Why `setAlarmClock`.** The adhan used to be an expo-notifications one-shot
 * (`setExactAndAllowWhileIdle`), and "sometimes" it did not come (2026-10-16).
 * Two causes were in the app — see `reminderReconcile.ts` — and the rest is
 * Android: a while-idle alarm can be deferred in Doze and rationed by the app
 * standby buckets, and a notification sound is silenced by silent mode and Do
 * Not Disturb. An alarm-clock alarm is the one kind Android never defers; it
 * wakes the phone from Doze ahead of time. The cost is the alarm icon in the
 * status bar, which for a prayer app is the next prayer.
 *
 * Reconciled by id, never cleared and re-added: an alarm due in the next
 * minute, or already past, is left alone to ring.
 */
object AlarmScheduler {
  private const val ACTION_FIRE = "expo.modules.taahudalarm.FIRE"
  private const val GRACE_MS = 60_000L
  /** How long an alarm whose time has passed is still kept, for Android to deliver. */
  private const val LATE_MS = 10 * 60_000L

  /**
   * `cards` says whose list this is: the reminders' or the prayers'. Each
   * replaces only its own, so syncing one never cancels the other.
   */
  fun setSchedule(context: Context, wanted: List<AlarmEntry>, cards: Boolean = false) = AlarmStore.update(context) { all ->
    val now = System.currentTimeMillis()
    val (old, others) = all.partition { isCard(it) == cards }
    val wantedIds = wanted.map { it.id }.toSet()
    // Natively made entries (a snooze, a check, a test) are not the plan's to cancel.
    val kept = old.filter { it.id !in wantedIds && isOwnEntry(it) && it.at > now - GRACE_MS }
    for (e in old) {
      if (e.id in wantedIds || isOwnEntry(e)) continue
      if (e.at <= now + GRACE_MS) continue
      cancel(context, e.id)
    }
    val future = wanted.filter { it.at > now }
    for (e in future) arm(context, e)
    val futureIds = future.map { it.id }.toSet()
    future + kept + old.filter { it !in kept && it.id !in futureIds && isDue(it, now) } + others
  }

  /**
   * Its time has come and it has not rung: ringing takes an entry out of the
   * store. Opening the app at that very moment used to drop it, and the
   * receiver, finding nothing under its id, stayed silent.
   */
  private fun isDue(e: AlarmEntry, now: Long) = e.at <= now && e.at > now - LATE_MS

  /** After a reboot, a clock change or an update: every future entry again. */
  fun rearmAll(context: Context) = AlarmStore.update(context) { all ->
    val now = System.currentTimeMillis()
    val live = all.filter { it.at > now }
    live.forEach { arm(context, it) }
    // Those just due are kept but not armed again: one missed while the phone was off is not rung late.
    live + all.filter { isDue(it, now) }
  }

  fun arm(context: Context, entry: AlarmEntry) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val fire = firePendingIntent(context, entry.id)
    if (entry.kind == "card" && (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms())) {
      // On time, but without the alarm-clock icon, which means the next prayer.
      am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, entry.at, fire)
      return
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
      // Tapping the clock icon's "next alarm" opens the Prayer screen — by the
      // entry's own link, which carries this edition's scheme (thabbit:// in
      // the public app, where a fixed taahud:// matched nothing).
      val show = PendingIntent.getActivity(
        context,
        entry.id.hashCode(),
        openIntent(context, entry.url),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      am.setAlarmClock(AlarmManager.AlarmClockInfo(entry.at, show), fire)
    } else {
      // Exact alarms refused in Settings: the best Android allows without them.
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, entry.at, fire)
    }
  }

  fun cancel(context: Context, id: String) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    am.cancel(firePendingIntent(context, id))
  }

  fun isCard(e: AlarmEntry): Boolean = e.id.startsWith("card:")

  fun isOwnEntry(e: AlarmEntry): Boolean = e.id.startsWith("snooze:") || e.id.startsWith("check:") || e.id.startsWith("test:")

  private fun firePendingIntent(context: Context, id: String): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java)
      .setAction(ACTION_FIRE)
      // The data URI makes each id its own PendingIntent, so one never replaces another.
      .setData(Uri.parse("taahud-alarm://fire/${Uri.encode(id)}"))
      .putExtra("id", id)
    return PendingIntent.getBroadcast(
      context,
      id.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  fun openIntent(context: Context, url: String): Intent =
    Intent(Intent.ACTION_VIEW, Uri.parse(url))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
}

/** The alarm went off: hand it to the service, which plays and shows it. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra("id") ?: return
    val entry = AlarmStore.find(context, id) ?: return
    if (entry.kind == "card") {
      CardNotice.show(context, entry)
      return
    }
    val start = Intent(context, AlarmService::class.java)
      .setAction(AlarmService.ACTION_PLAY)
      .putExtra(AlarmService.EXTRA_ENTRY, entry.json.toString())
    try {
      ContextCompat.startForegroundService(context, start)
    } catch (e: Exception) {
      // Android refused a foreground service: log it, so Diagnostics can say so.
      AlarmStore.log(context, entry, played = false)
    }
  }
}

/** Alarms do not survive a reboot or a clock change on their own. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action in HEARD) AlarmScheduler.rearmAll(context)
  }

  private companion object {
    /** The manifest's own list. */
    val HEARD = setOf(
      Intent.ACTION_LOCKED_BOOT_COMPLETED,
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED,
    )
  }
}
