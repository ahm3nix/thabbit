package expo.modules.taahudalarm

import android.app.Activity
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.os.Build
import android.os.Bundle
import android.text.format.DateFormat
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.util.Date
import kotlin.random.Random

/**
 * The alarm over the lock screen — "a person who cannot wake up for Fajr",
 * asked for on 2026-10-16. Three switches, his choice, any combination:
 *
 *  - **Snooze**: five minutes, at most three times, then only Stop.
 *  - **Solve a sum to stop it**: a small sum before Stop works, so it cannot
 *    be switched off half-asleep. The adhan keeps playing until it is right;
 *    the volume keys and swiping the notification do not quiet it.
 *  - **"Are you up?"**: five minutes after Stop the service asks again; no tap
 *    within a minute and the full alarm rings again (see `AlarmService`).
 *
 * Once a wake alarm (Fajr, Tahajjud) is stopped, the waking-up du'a comes up on
 * the same screen, the way the sum does (his ask, 2026-12-06). The adhan is
 * already quiet by then; Done, Back or the volume keys behave as normal.
 *
 * Drawn in code rather than from layout files: one screen, and every word on
 * it arrives translated in the entry. The look is the app's own night one: a
 * glass card on dark emerald (src/theme.ts, 2026-12-22).
 *
 * "card" is the same screen for everything that is not a wake alarm — the
 * adhan, the iqama and every reminder. It asks nothing: Close, Back or the
 * screen going off all let it go.
 */
class AlarmActivity : Activity() {
  companion object {
    @Volatile var live: AlarmActivity? = null
    private const val GOLD = "#F0C75E"
    private const val MINT = "#5FE3A1"
    private const val INK = "#08201A"
    private const val MIST = "#F1F7F5"
    private const val HAZE = "#A6BAB4"
    private const val EMBER = "#FF9A94"
    private val GLASS = intArrayOf(0x20FFFFFF, 0x0BFFFFFF, 0x12FFFFFF)
  }

  private lateinit var entry: AlarmEntry
  private var mode = "ring"
  private var x = 0
  private var y = 0
  private var answer = ""
  private var wrong = false
  private lateinit var root: LinearLayout
  /** The glass card the words sit on; the buttons are under it, on the ground. */
  private lateinit var panel: LinearLayout

  /** Something here still needs answering, so no reminder may cover it. */
  val busy: Boolean get() = mode != "card" && mode != "open" && mode != "done"

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      // Shown over the lock screen, and nothing more: requestDismissKeyguard
      // brought the PIN pad up over the alarm (2026-10-21). Stop works locked.
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
          WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD,
      )
    }
    root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(24), dp(56), dp(24), dp(32))
      background = ground()
    }
    edgeToEdge()
    setContentView(root)
    live = this
    load(intent)
  }

  /**
   * The ground reaches every edge. Left alone, the camera strip came out black
   * and the navigation strip white (seen on the phone, 2026-12-22). The words
   * and buttons still keep clear of both.
   */
  private fun edgeToEdge() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
      @Suppress("DEPRECATION")
      window.navigationBarColor = Color.BLACK
      return
    }
    window.attributes = window.attributes.apply {
      layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
    }
    window.setDecorFitsSystemWindows(false)
    @Suppress("DEPRECATION")
    window.navigationBarColor = Color.TRANSPARENT
    window.isNavigationBarContrastEnforced = false
    root.setOnApplyWindowInsetsListener { v, insets ->
      val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
      v.setPadding(dp(24), maxOf(dp(56), bars.top + dp(24)), dp(24), dp(32) + bars.bottom)
      insets
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    load(intent)
  }

  override fun onDestroy() {
    if (live === this) live = null
    super.onDestroy()
  }

  /**
   * Both volume keys are ours while the alarm is up, so neither turns the alarm
   * stream down. Volume-down asks the service to silence, which it refuses for
   * an alarm only its sum can stop (see AlarmService.silence).
   */
  override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
    if ((keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP) && mode != "done" && mode != "dua" && (mode != "card" || ringing())) {
      if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
        startService(Intent(this, AlarmService::class.java).setAction(AlarmService.ACTION_SILENCE))
      }
      return true
    }
    return super.onKeyDown(keyCode, event)
  }

  @Deprecated("The alarm is answered with its own buttons, never dismissed by Back.")
  override fun onBackPressed() {
    if (!busy || mode == "dua") super.onBackPressed()
  }

  private fun load(intent: Intent) {
    val raw = intent.getStringExtra(AlarmService.EXTRA_ENTRY) ?: AlarmService.current?.json?.toString()
    if (raw == null) {
      finish()
      return
    }
    val next = AlarmEntry(JSONObject(raw))
    val nextMode = intent.getStringExtra("mode") ?: "ring"
    // A tapped reminder passes straight through to the app.
    if (nextMode == "open") {
      if (::entry.isInitialized && busy) openApp(next) else {
        mode = "open"
        openApp(next)
      }
      return
    }
    // Two may land together; the alarm keeps the screen.
    if (nextMode == "card" && ::entry.isInitialized && busy) return
    show(next, nextMode)
  }

  /** Called by the service too, when an unanswered "Are you up?" rings again. */
  fun show(next: AlarmEntry, nextMode: String) {
    runOnUiThread {
      entry = next
      mode = nextMode
      render()
    }
  }

  private fun ringing() = AlarmService.current?.id == entry.id

  private fun render() {
    // An alarm holds the screen on until it is answered; a reminder lets it sleep.
    if (mode == "card") window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    else window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    root.removeAllViews()
    if (mode == "card") root.addView(spacer())
    panel = glass()
    root.addView(panel)
    panel.addView(text(entry.title, 18f, GOLD, bold = true))
    panel.addView(text(DateFormat.getTimeFormat(this).format(Date()), 64f, MIST, light = true))
    entry.word("line", "").takeIf { it.isNotEmpty() }?.let { panel.addView(text(it, 26f, GOLD, serif = true).apply { setPadding(0, dp(18), 0, 0) }) }
    if (mode == "card") {
      renderCard()
      return
    }
    root.addView(spacer())
    when (mode) {
      "sum" -> renderSum()
      "check" -> renderCheck()
      "dua" -> renderDua()
      else -> renderRing()
    }
  }

  /** A reminder, or an adhan or iqama as it sounds: what it is, and two ways on. */
  private fun renderCard() {
    if (entry.body.isNotEmpty()) panel.addView(text(entry.body, 18f, MIST).apply { setPadding(0, dp(8), 0, 0) })
    root.addView(spacer())
    if (entry.kind == "card") {
      root.addView(button(entry.word("open", "Open"), primary = true) { openApp(entry) })
    } else if (ringing()) {
      root.addView(button(entry.word("stop", "Stop"), primary = true) {
        // The service leaves the notification standing; only the sound goes.
        startService(Intent(this, AlarmService::class.java).setAction(AlarmService.ACTION_STOP))
        close()
      })
    }
    root.addView(button(entry.word("close", "Close"), primary = false) {
      if (entry.kind == "card") clearNotice(entry)
      close()
    })
  }

  private fun close() {
    mode = "done"
    finish()
  }

  private fun clearNotice(e: AlarmEntry) {
    (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).cancel(CardNotice.notificationId(e))
  }

  /** Into the app at the reminder's own screen, asking for the phone's lock first. */
  private fun openApp(e: AlarmEntry) {
    clearNotice(e)
    AlarmStore.setOpen(this, e.url)
    val go = {
      packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it) }
      if (!busy) close()
    }
    val lock = getSystemService(KEYGUARD_SERVICE) as KeyguardManager
    if (lock.isKeyguardLocked && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      lock.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
        override fun onDismissSucceeded() { go() }
      })
    } else {
      go()
    }
  }

  private fun renderRing() {
    panel.addView(text(entry.body, 16f, HAZE))
    root.addView(spacer())
    root.addView(button(if (entry.sum) entry.word("stopSum", "Stop — solve a sum") else entry.word("stop", "Stop"), primary = true) {
      if (entry.sum) {
        x = Random.nextInt(3, 10)
        y = Random.nextInt(4, 10)
        answer = ""
        wrong = false
        mode = "sum"
        render()
      } else {
        stopAlarm()
      }
    })
    if (entry.snooze) {
      val left = AlarmService.MAX_SNOOZES - entry.snoozed
      if (left > 0) {
        root.addView(button(entry.word("snooze", "Snooze 5 min · {n} left").replace("{n}", left.toString()), primary = false) {
          startService(Intent(this, AlarmService::class.java).setAction(AlarmService.ACTION_SNOOZE))
          finish()
        })
      } else {
        root.addView(text(entry.word("noSnooze", "No snoozes left"), 13f, HAZE))
      }
    }
  }

  private fun renderSum() {
    root.addView(text("$x + $y =", 32f, MIST, bold = true))
    root.addView(text(if (answer.isEmpty()) " " else answer, 30f, GOLD, bold = true))
    root.addView(
      text(
        if (wrong) entry.word("wrong", "Not quite — try again") else entry.word("sumHint", "The adhan keeps playing until it is right"),
        13f,
        if (wrong) EMBER else HAZE,
      ),
    )
    root.addView(spacer())
    val keys = listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✓")
    for (row in keys.chunked(3)) {
      val line = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) }
      }
      for (k in row) {
        val b = button(k, primary = k == "✓") { key(k) }
        b.layoutParams = LinearLayout.LayoutParams(0, dp(56), 1f).apply { marginStart = dp(4); marginEnd = dp(4) }
        line.addView(b)
      }
      root.addView(line)
    }
  }

  private fun key(k: String) {
    when (k) {
      "⌫" -> answer = answer.dropLast(1)
      "✓" -> {
        if (answer.toIntOrNull() == x + y) {
          stopAlarm()
          return
        }
        wrong = true
        answer = ""
      }
      else -> if (answer.length < 3) answer += k
    }
    render()
  }

  private fun renderCheck() {
    root.addView(text(entry.word("check", "Are you up?"), 26f, MIST, bold = true))
    root.addView(text(entry.word("checkHint", "Tap within a minute, or the adhan rings again"), 13f, HAZE))
    root.addView(spacer())
    root.addView(button(entry.word("up", "I'm up"), primary = true) { stopAlarm() })
  }

  private fun stopAlarm() {
    startService(Intent(this, AlarmService::class.java).setAction(AlarmService.ACTION_STOP))
    // The du'a follows the first stop only: "I'm up" later is not a second waking.
    if (mode != "check" && entry.word("duaAr", "").isNotEmpty()) {
      mode = "dua"
      render()
      return
    }
    mode = "done"
    finish()
  }

  /** The waking-up du'a, as a card: Arabic large, the meaning and its source under it. */
  private fun renderDua() {
    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(20), dp(20), dp(20), dp(20))
      background = GradientDrawable().apply {
        cornerRadius = dp(22).toFloat()
        colors = GLASS
        setStroke(dp(1), Color.parseColor("#59F0C75E"))
      }
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    }
    card.addView(text(entry.word("duaTitle", ""), 14f, GOLD, bold = true))
    card.addView(
      text(entry.word("duaAr", ""), 28f, MIST, serif = true).apply {
        textDirection = View.TEXT_DIRECTION_RTL
        setLineSpacing(0f, 1.35f)
        setPadding(0, dp(12), 0, dp(4))
      },
    )
    entry.word("duaMeaning", "").takeIf { it.isNotEmpty() }?.let {
      card.addView(text(it, 15f, HAZE).apply { setLineSpacing(0f, 1.2f) })
    }
    card.addView(text(entry.word("duaSrc", ""), 12f, GOLD).apply { setPadding(0, dp(8), 0, 0) })
    root.addView(card)
    root.addView(spacer())
    root.addView(button(entry.word("duaDone", "Done"), primary = true) {
      mode = "done"
      finish()
    })
  }

  private fun text(s: String, size: Float, color: String, bold: Boolean = false, light: Boolean = false, serif: Boolean = false) =
    TextView(this).apply {
      text = s
      setTextColor(Color.parseColor(color))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
      gravity = Gravity.CENTER
      typeface = when {
        serif -> Typeface.SERIF
        bold -> Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        light -> Typeface.create("sans-serif-light", Typeface.NORMAL)
        else -> Typeface.DEFAULT
      }
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(6) }
    }

  private fun button(label: String, primary: Boolean, onClick: () -> Unit) =
    Button(this).apply {
      text = label
      isAllCaps = false
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
      stateListAnimator = null
      setTextColor(Color.parseColor(if (primary) INK else MIST))
      background = GradientDrawable().apply {
        cornerRadius = dp(28).toFloat()
        if (primary) setColor(Color.parseColor(MINT)) else {
          setColor(Color.parseColor("#14FFFFFF"))
          setStroke(dp(1), Color.parseColor("#33FFFFFF"))
        }
      }
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(56)).apply { topMargin = dp(10) }
      setOnClickListener { onClick() }
    }

  /** Dark emerald with two still glows: green at the top left, gold at the foot. */
  private fun ground(): LayerDrawable {
    val m = resources.displayMetrics
    fun glow(color: String, x: Float, y: Float) = GradientDrawable().apply {
      gradientType = GradientDrawable.RADIAL_GRADIENT
      gradientRadius = m.widthPixels * 0.95f
      setGradientCenter(x, y)
      val c = Color.parseColor(color)
      colors = intArrayOf(c, c and 0x00FFFFFF)
    }
    return LayerDrawable(arrayOf(ColorDrawable(Color.parseColor("#0A1712")), glow("#CC10482F", 0f, 0f), glow("#CC3E3617", 1f, 1f)))
  }

  private fun glass() = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER_HORIZONTAL
    setPadding(dp(20), dp(20), dp(20), dp(24))
    background = GradientDrawable().apply {
      cornerRadius = dp(22).toFloat()
      orientation = GradientDrawable.Orientation.TL_BR
      colors = GLASS
      setStroke(dp(1), Color.parseColor("#33FFFFFF"))
    }
    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
  }

  private fun spacer() = View(this).apply { layoutParams = LinearLayout.LayoutParams(1, 0, 1f) }

  private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()
}
