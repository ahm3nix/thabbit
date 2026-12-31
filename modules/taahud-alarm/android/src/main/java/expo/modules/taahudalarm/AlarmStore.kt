package expo.modules.taahudalarm

import android.content.Context
import android.content.SharedPreferences
import android.os.UserManager
import org.json.JSONArray
import org.json.JSONObject

/**
 * One prayer alarm, as the app plans it (src/lib/prayerAlarms.ts) and hands it
 * over as JSON. Every word on screen comes in already translated: the native
 * side knows no language.
 *
 * kind:
 *  - "adhan": the adhan once, a notification with Stop.
 *  - "alarm": full screen over the lock screen, looping until stopped.
 *  - "soft":  a short tone and a notification (Ishraq, Eid — no adhan for them).
 *  - "check": "Are you up?" after an alarm was stopped.
 *  - "card":  a reminder (a category, the ruqyah, al-Kahf), shown as a card with
 *    its notification on the reminder's own channel. See `CardNotice`.
 */
data class AlarmEntry(val json: JSONObject) {
  val id: String get() = json.getString("id")
  val at: Long get() = json.getLong("at")
  val kind: String get() = json.optString("kind", "adhan")
  val sound: String get() = json.optString("sound", "adhan")
  val title: String get() = json.optString("title", "")
  val body: String get() = json.optString("body", "")
  /** A card's notification channel, made by the app with its own voice. */
  val channel: String get() = json.optString("channel", "")
  val url: String get() = json.optString("url", "taahud://prayer")
  val snooze: Boolean get() = json.optBoolean("snooze", true)
  val sum: Boolean get() = json.optBoolean("sum", true)
  val check: Boolean get() = json.optBoolean("check", true)
  val throughSilent: Boolean get() = json.optBoolean("throughSilent", true)
  val vibrate: Boolean get() = json.optBoolean("vibrate", true)
  /** Alarm-stream volume in percent while it rings; 0 leaves the phone's own. */
  val volume: Int get() = if (json.isNull("volume")) 0 else json.optInt("volume", 0)
  val snoozed: Int get() = json.optInt("snoozed", 0)
  fun word(key: String, fallback: String): String = json.optJSONObject("words")?.optString(key, fallback) ?: fallback

  fun copy(id: String, at: Long, kind: String = this.kind, snoozed: Int = this.snoozed): AlarmEntry {
    val j = JSONObject(json.toString())
    j.put("id", id)
    j.put("at", at)
    j.put("kind", kind)
    j.put("snoozed", snoozed)
    return AlarmEntry(j)
  }
}

/** The entries and a short fire log, kept where they survive a reboot. */
object AlarmStore {
  private const val PREFS = "taahud_alarm"
  private const val ENTRIES = "entries"
  private const val LOG = "log"
  private const val OPEN = "open"
  private const val LOG_SIZE = 20

  fun entries(context: Context): List<AlarmEntry> {
    val raw = prefs(context).getString(ENTRIES, "[]") ?: "[]"
    return try {
      val arr = JSONArray(raw)
      (0 until arr.length()).map { AlarmEntry(arr.getJSONObject(it)) }
    } catch (e: Exception) {
      emptyList()
    }
  }

  private fun save(context: Context, entries: List<AlarmEntry>) {
    val arr = JSONArray()
    entries.forEach { arr.put(it.json) }
    prefs(context).edit().putString(ENTRIES, arr.toString()).apply()
  }

  /**
   * The only way to change the list: read, change and write as one step. The
   * app plans on its own thread while a ring, a snooze or a reboot writes from
   * the main one, and either used to be able to undo the other.
   */
  @Synchronized
  fun update(context: Context, change: (List<AlarmEntry>) -> List<AlarmEntry>) = save(context, change(entries(context)))

  fun find(context: Context, id: String): AlarmEntry? = entries(context).firstOrNull { it.id == id }

  /** Adds or replaces one entry — a snooze, a check, a test. */
  fun put(context: Context, entry: AlarmEntry) {
    update(context) { all -> all.filter { it.id != entry.id } + entry }
  }

  fun remove(context: Context, id: String) {
    update(context) { all -> all.filter { it.id != id } }
  }

  /** What rang and when, newest first — for the Diagnostics screen. */
  fun log(context: Context, entry: AlarmEntry, played: Boolean) {
    val arr = try { JSONArray(prefs(context).getString(LOG, "[]")) } catch (e: Exception) { JSONArray() }
    val item = JSONObject()
      .put("id", entry.id)
      .put("at", entry.at)
      .put("firedAt", System.currentTimeMillis())
      .put("kind", entry.kind)
      .put("played", played)
    val out = JSONArray().put(item)
    for (i in 0 until minOf(arr.length(), LOG_SIZE - 1)) out.put(arr.get(i))
    prefs(context).edit().putString(LOG, out.toString()).apply()
  }

  /**
   * Where a tapped card goes, kept for the app to collect. Not a deep link: a
   * link from outside may not choose the category being recorded into
   * (src/lib/systemPath.ts), and only this app can write here.
   */
  fun setOpen(context: Context, url: String) {
    prefs(context).edit().putString(OPEN, url).commit()
  }

  fun takeOpen(context: Context): String? {
    val url = prefs(context).getString(OPEN, null) ?: return null
    prefs(context).edit().remove(OPEN).apply()
    return url
  }

  fun logJson(context: Context): String = prefs(context).getString(LOG, "[]") ?: "[]"

  /**
   * Device-protected storage, so the alarms can be read before the first unlock
   * after a restart (see the manifest). The ordinary storage cannot be opened
   * then. Entries written there by older builds are moved over once, while
   * unlocked, and only if nothing has been written here yet.
   */
  private fun prefs(context: Context): SharedPreferences {
    val dp = context.createDeviceProtectedStorageContext()
    if (!moved) {
      val um = context.getSystemService(Context.USER_SERVICE) as UserManager
      if (um.isUserUnlocked) {
        if (!dp.getSharedPreferences(PREFS, Context.MODE_PRIVATE).contains(ENTRIES)) {
          dp.moveSharedPreferencesFrom(context, PREFS)
        }
        moved = true
      }
    }
    return dp.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  }

  @Volatile private var moved = false
}
