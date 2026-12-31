package expo.modules.taahudalarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.VolumeProvider
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Plays a prayer alarm and keeps it on screen — a foreground service, so
 * Android lets the sound finish (or keep going) with the phone asleep.
 *
 * The sound is played here, through `MediaPlayer`, not as a notification's
 * sound: a notification sound is cut short when the notification is touched,
 * and silenced by silent mode and Do Not Disturb. With `throughSilent` (his
 * choice: all five, always — a switch, on by default) it plays on the alarm
 * stream, which both of those let through; otherwise on the notification
 * stream, which respects them.
 */
class AlarmService : Service() {
  companion object {
    const val ACTION_PLAY = "expo.modules.taahudalarm.PLAY"
    const val ACTION_STOP = "expo.modules.taahudalarm.STOP"
    const val ACTION_SNOOZE = "expo.modules.taahudalarm.SNOOZE"
    const val ACTION_SILENCE = "expo.modules.taahudalarm.SILENCE"
    private const val ACTION_REPOST = "expo.modules.taahudalarm.REPOST"
    const val EXTRA_ENTRY = "entry"
    const val SNOOZE_MS = 5 * 60_000L
    const val MAX_SNOOZES = 3
    const val CHECK_AFTER_MS = 5 * 60_000L
    const val CHECK_WINDOW_MS = 60_000L
    private const val NOTIFICATION_ID = 4632
    /** An iqama or adhan that fell due while a wake alarm rang (see besideAlarm). */
    private const val BESIDE_ID = 4633
    const val CHANNEL_PRAYER = "taahud-prayer-v1"
    const val CHANNEL_WAKE = "taahud-wake-v1"

    /** The channel a ring is posted on, made (or renamed) before it is used. */
    fun ensureChannel(context: Context, wake: Boolean, name: String) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      // Silent channels: the service plays the sound itself (see the class note).
      val ch = NotificationChannel(if (wake) CHANNEL_WAKE else CHANNEL_PRAYER, name, NotificationManager.IMPORTANCE_HIGH)
      ch.setSound(null, null)
      ch.enableVibration(wake)
      if (wake) ch.vibrationPattern = longArrayOf(0, 600, 400, 600)
      ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      nm.createNotificationChannel(ch)
    }

    /** What is ringing now, for the alarm screen. */
    @Volatile var current: AlarmEntry? = null
  }

  private var player: MediaPlayer? = null
  private val handler = Handler(Looper.getMainLooper())
  private var escalate: Runnable? = null
  private var vibrator: Vibrator? = null
  /** The phone's alarm volume before we raised it, put back when the ringing stops. */
  private var savedVolume: Int? = null
  /** Volume-down while ringing: see `listenForVolumeDown`. */
  private var session: MediaSession? = null
  private var volumeReceiver: BroadcastReceiver? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_PLAY -> {
        val entry = intent.getStringExtra(EXTRA_ENTRY)?.let { AlarmEntry(JSONObject(it)) }
        val ringing = current
        if (entry == null) {
          stopSelf()
        } else if (ringing != null && isWake(ringing) && !isWake(entry)) {
          besideAlarm(ringing, entry)
        } else {
          play(entry)
        }
      }
      ACTION_STOP -> stop(scheduleCheck = true)
      ACTION_SNOOZE -> snooze()
      ACTION_SILENCE -> silence()
      // A wake alarm's notification swiped away while it still rings: put it back, or nothing is left to tap.
      ACTION_REPOST -> current?.let {
        if (it.kind == "alarm" || it.kind == "check") {
          (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIFICATION_ID, buildNotification(it, true))
        }
      }
      else -> stopSelf()
    }
    return START_NOT_STICKY
  }

  private fun isWake(entry: AlarmEntry) = entry.kind == "alarm" || entry.kind == "check"

  /**
   * An adhan, iqama or soft tone due while a wake alarm still rings leaves the
   * alarm alone and only posts its own silent notification. It used to take
   * over: on 2026-11-29 the Fajr iqama, five minutes after the adhan, swapped
   * the looping alarm and its sum for a 23-second tone, and when that ended
   * nothing was left ringing — "the adhan comes and then iqama and it stops".
   *
   * The receiver started us with startForegroundService, so the foreground
   * notification is posted again (only alerting once) for Android's count.
   */
  private fun besideAlarm(ringing: AlarmEntry, entry: AlarmEntry) {
    AlarmStore.remove(this, entry.id)
    val again = buildNotification(ringing, true).apply { flags = flags or Notification.FLAG_ONLY_ALERT_ONCE }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, again, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(NOTIFICATION_ID, again)
    }
    try {
      (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
        .notify(BESIDE_ID, buildNotification(entry, false, ended = true))
    } catch (_: Exception) {
    }
    AlarmStore.log(this, entry, played = false)
  }

  private fun play(entry: AlarmEntry) {
    stopPlayer()
    escalate?.let { handler.removeCallbacks(it) }
    current = entry
    AlarmStore.remove(this, entry.id)
    val wake = entry.kind == "alarm" || entry.kind == "check"
    val notification = buildNotification(entry, wake)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    if (entry.throughSilent) raiseVolume(entry.volume)
    val played = startSound(
      if (entry.kind == "check") "taahud_chime" else entry.sound,
      loop = wake,
      throughSilent = entry.throughSilent,
    )
    // Only an alarm vibrates: three minutes of it under every Dhuhr adhan would be a punishment.
    if (entry.vibrate && wake) startVibration()
    listenForVolumeDown()
    AlarmStore.log(this, entry, played)
    // The full-screen intent is only honoured on a locked or idle phone; in use,
    // Android shows a heads-up instead — "alarm is not full screen" (2026-10-21).
    // With "display over other apps" granted, Android lets a service open an
    // activity from the background, so the alarm screen comes up either way.
    if (wake && Settings.canDrawOverlays(this)) {
      try {
        startActivity(alarmScreen(entry))
      } catch (_: Exception) {
        // The full-screen intent on the notification is still there.
      }
    }
    // The adhan, iqama and soft tones come up as a card too (2026-12-22).
    if (!wake && CardNotice.canCover(this)) CardNotice.open(this, entry)
    // Nothing is playing, so nothing will ever say it has ended: end it here,
    // leaving the notification. A wake alarm stays up; its screen and vibration still work.
    if (!wake && !played) return finished()
    if (entry.kind == "check") {
      // No answer within a minute: the full alarm again.
      val r = Runnable {
        val again = entry.copy(id = "check-ring:${System.currentTimeMillis()}", at = System.currentTimeMillis(), kind = "alarm")
        play(again)
        AlarmActivity.live?.show(again, "ring")
      }
      escalate = r
      handler.postDelayed(r, CHECK_WINDOW_MS)
    }
  }

  private fun startSound(name: String, loop: Boolean, throughSilent: Boolean): Boolean {
    // A sound this build does not ship (the iqama, in a build without it) falls
    // back to the chime — never to the adhan, which would call it a second time.
    val res = resources.getIdentifier(name, "raw", packageName).takeIf { it != 0 }
      ?: resources.getIdentifier(if (name == "adhan") "adhan" else "taahud_chime", "raw", packageName).takeIf { it != 0 }
      ?: resources.getIdentifier("adhan", "raw", packageName)
    if (res == 0) return false
    val p = MediaPlayer()
    return try {
      p.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(if (throughSilent) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION_EVENT)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
      p.setDataSource(this, Uri.parse("android.resource://$packageName/$res"))
      p.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)
      p.isLooping = loop
      if (!loop) p.setOnCompletionListener { finished() }
      p.prepare()
      p.start()
      player = p
      true
    } catch (e: Exception) {
      p.release()
      false
    }
  }

  /**
   * Volume-down (2026-10-21): on the plain adhan it stops it, as Stop would; on
   * an alarm with Snooze left it snoozes it (2026-11-29); on any other wake alarm it only mutes — sound and vibration go, but the screen stays
   * until Stop, the sum or "I'm up", which is the point of those switches.
   * An "Are you up?" chime keeps its one-minute escalation: muting it is not
   * an answer, and that check exists for the half-asleep.
   *
   * **With "Solve a sum" on, nothing here** (2026-10-24). He slept through a
   * Fajr alarm, most likely by pressing the side key half-asleep: a mute is a
   * stop that leaves the screen behind. Only the right answer ends that one.
   */
  private fun silence() {
    val entry = current ?: return
    if (unmutable(entry)) return
    if (entry.kind != "alarm" && entry.kind != "check") return stop(scheduleCheck = true)
    // An alarm with Snooze, and snoozes left: the side button snoozes it, as a
    // phone's alarm clock does (his ask, 2026-11-29: "when snooze, the alarm goes
    // again by side button"). It rings again in five minutes.
    if (entry.kind == "alarm" && entry.snooze && entry.snoozed < MAX_SNOOZES) {
      AlarmActivity.live?.let { a -> a.runOnUiThread { a.finish() } }
      return snooze()
    }
    stopPlayer()
  }

  /** A wake alarm that only its sum can stop: the volume keys and a swipe leave it ringing. */
  private fun unmutable(entry: AlarmEntry) = entry.kind == "alarm" && entry.sum

  /**
   * Three ways volume-down can reach us, layered because none of them can be
   * tried here and each Android skin differs:
   *  1. AlarmActivity.onKeyDown, while the alarm screen is in front.
   *  2. A media session playing to a "remote" volume, so the volume keys adjust
   *     us instead of a stream — the path with the screen off or another app up.
   *  3. The volume-changed broadcast, when a key lowers a stream anyway. Our own
   *     raiseVolume only ever goes up, and this is set up after it.
   * All released in stopPlayer.
   */
  private fun listenForVolumeDown() {
    try {
      session = MediaSession(this, "TaahudAlarm").apply {
        // MediaSession hands volume keys to the VolumeProvider through its callback
        // handler, and drops them when no callback is set. Without this line the
        // panel showed "Thabbit personal 5 of 10" and the adhan played on (his
        // report, 2026-11-29: "I tap the side button down, it didn't go silent").
        setCallback(object : MediaSession.Callback() {}, handler)
        setPlaybackState(PlaybackState.Builder().setState(PlaybackState.STATE_PLAYING, 0, 1f).build())
        setPlaybackToRemote(object : VolumeProvider(VOLUME_CONTROL_RELATIVE, 10, 5) {
          override fun onAdjustVolume(direction: Int) {
            if (direction < 0) handler.post { silence() }
          }
        })
        isActive = true
      }
    } catch (_: Exception) {
    }
    val r = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        val now = intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_VALUE", -1)
        val before = intent.getIntExtra("android.media.EXTRA_PREV_VOLUME_STREAM_VALUE", -1)
        if (now < 0 || before < 0 || now >= before) return
        val entry = current
        if (entry != null && unmutable(entry)) {
          // A key got past the media session and turned the stream down: put it
          // back. Raising it reads as a volume-up here, so this cannot loop.
          val stream = intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_TYPE", -1)
          if (stream >= 0) handler.post { putBack(stream, before) }
        } else {
          handler.post { silence() }
        }
      }
    }
    try {
      ContextCompat.registerReceiver(this, r, IntentFilter("android.media.VOLUME_CHANGED_ACTION"), ContextCompat.RECEIVER_EXPORTED)
      volumeReceiver = r
    } catch (_: Exception) {
    }
  }

  private fun putBack(stream: Int, volume: Int) {
    try {
      (getSystemService(Context.AUDIO_SERVICE) as AudioManager).setStreamVolume(stream, volume, 0)
    } catch (_: Exception) {
      // Do Not Disturb policy can refuse it (SecurityException), and a stream
      // number Android does not know throws too: neither may stop the alarm.
    }
  }

  private fun stopListening() {
    volumeReceiver?.let {
      try {
        unregisterReceiver(it)
      } catch (_: Exception) {
      }
    }
    volumeReceiver = null
    session?.let {
      it.isActive = false
      it.release()
    }
    session = null
  }

  /** Stopped — by the notification's Stop, or the alarm screen once the sum is right. */
  private fun stop(scheduleCheck: Boolean) {
    val entry = current
    // An adhan, iqama or soft tone stopped early (Stop, a swipe, the side
    // button) only goes quiet: its notification stays, as when it plays to the
    // end. On 2026-12-01 he stopped Isha during a call and was left with no
    // sign it had come. A wake alarm stopped by its sum still clears.
    if (entry != null && !isWake(entry)) return finished()
    escalate?.let { handler.removeCallbacks(it) }
    stopPlayer()
    current = null
    if (scheduleCheck && entry != null && entry.kind == "alarm" && entry.check) {
      val check = entry.copy(id = "check:${entry.id}", at = System.currentTimeMillis() + CHECK_AFTER_MS, kind = "check")
      AlarmStore.put(this, check)
      AlarmScheduler.arm(this, check)
    }
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  /**
   * The adhan or a soft tone has played to its end. The notification stays, so
   * it can still be read: the iqama reminder's two-second chime took it away
   * after "1 second" (his report, 2026-11-24). Detached from the service, it is
   * a plain notification — tap opens the app, a swipe clears it, the next ring
   * replaces it.
   */
  private fun finished() {
    val entry = current
    escalate?.let { handler.removeCallbacks(it) }
    stopPlayer()
    current = null
    if (entry == null) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      stopForeground(STOP_FOREGROUND_DETACH)
      try {
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIFICATION_ID, buildNotification(entry, false, ended = true))
      } catch (_: Exception) {
      }
    }
    stopSelf()
  }

  private fun snooze() {
    val entry = current ?: return stop(scheduleCheck = false)
    val next = entry.copy(
      id = "snooze:${entry.id.removePrefix("snooze:")}",
      at = System.currentTimeMillis() + SNOOZE_MS,
      snoozed = entry.snoozed + 1,
    )
    AlarmStore.put(this, next)
    AlarmScheduler.arm(this, next)
    stop(scheduleCheck = false)
  }

  /**
   * The alarm stream up to the chosen share of its maximum — "sound volume", he
   * asked, so a Fajr alarm is not left at whatever the phone was turned down to
   * last night. Only ever raised, and put back afterwards.
   */
  private fun raiseVolume(percent: Int) {
    if (percent <= 0) return
    val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
    val want = (max * percent + 99) / 100
    val now = am.getStreamVolume(AudioManager.STREAM_ALARM)
    if (want <= now) return
    try {
      if (savedVolume == null) savedVolume = now
      am.setStreamVolume(AudioManager.STREAM_ALARM, want, 0)
    } catch (_: SecurityException) {
      // Do Not Disturb policy can refuse it; the sound still plays at the phone's volume.
    }
  }

  private fun restoreVolume() {
    val v = savedVolume ?: return
    savedVolume = null
    try {
      (getSystemService(Context.AUDIO_SERVICE) as AudioManager).setStreamVolume(AudioManager.STREAM_ALARM, v, 0)
    } catch (_: SecurityException) {
    }
  }

  /**
   * Long, full-strength pulses on repeat until it is stopped — "mobile vibrate
   * fully so person can wake up". Marked as an alarm so silent mode lets it through.
   */
  private fun startVibration() {
    val v = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }
    if (!v.hasVibrator()) return
    val timings = longArrayOf(0, 1000, 400, 1000, 400)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val effect = VibrationEffect.createWaveform(timings, intArrayOf(0, 255, 0, 255, 0), 1)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        } else {
          @Suppress("DEPRECATION")
          v.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        }
      } else {
        @Suppress("DEPRECATION")
        v.vibrate(timings, 1)
      }
      vibrator = v
    } catch (_: Exception) {
    }
  }

  private fun stopPlayer() {
    // Before restoreVolume: putting the volume back down must not read as a volume-down.
    stopListening()
    vibrator?.cancel()
    vibrator = null
    restoreVolume()
    player?.let {
      try {
        it.stop()
      } catch (_: Exception) {
      }
      it.release()
    }
    player = null
  }

  override fun onDestroy() {
    stopPlayer()
    escalate?.let { handler.removeCallbacks(it) }
    super.onDestroy()
  }

  private fun alarmScreen(entry: AlarmEntry) = Intent(this, AlarmActivity::class.java)
    .putExtra(EXTRA_ENTRY, entry.json.toString())
    .putExtra("mode", if (entry.kind == "check") "check" else "ring")
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)

  private fun buildNotification(entry: AlarmEntry, wake: Boolean, ended: Boolean = false): Notification {
    ensureChannel(this, wake, if (wake) entry.word("channelWake", "Prayer alarms") else entry.word("channelPrayer", "Adhan"))
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val builder = NotificationCompat.Builder(this, if (wake) CHANNEL_WAKE else CHANNEL_PRAYER)
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle(entry.title)
      .setContentText(entry.body)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(wake)
      .setAutoCancel(!wake)
    if (wake) {
      val pi = PendingIntent.getActivity(this, 1, alarmScreen(entry), flags)
      val repost = PendingIntent.getService(this, 4, Intent(this, AlarmService::class.java).setAction(ACTION_REPOST), flags)
      builder.setFullScreenIntent(pi, true).setContentIntent(pi).setDeleteIntent(repost)
    } else {
      val open = PendingIntent.getActivity(this, 2, AlarmScheduler.openIntent(this, entry.url), flags)
      val stop = PendingIntent.getService(this, 3, Intent(this, AlarmService::class.java).setAction(ACTION_STOP), flags)
      builder.setContentIntent(open)
      if (!ended && CardNotice.canCover(this)) {
        builder.setFullScreenIntent(PendingIntent.getActivity(this, 5, CardNotice.screen(this, entry, "card"), flags), true)
      }
      // Once the sound has ended there is nothing to stop: a tap or a swipe clears it.
      if (ended) builder.setSilent(true) else builder.addAction(0, entry.word("stop", "Stop"), stop).setDeleteIntent(stop)
    }
    return builder.build()
  }
}
