/**
 * Lets the prayer alarms run before the first unlock after a restart.
 *
 * The alarm receivers and service are `directBootAware` (see
 * modules/taahud-alarm's manifest), so Android starts the app's process while
 * the phone is still locked. That process runs `MainApplication.onCreate`
 * first, and React Native and the Expo modules read the ordinary (credential-
 * encrypted) storage, which cannot be opened yet. So while locked, onCreate
 * skips them and runs them on ACTION_USER_UNLOCKED instead. No screen of the
 * app can open before the unlock, so nothing needs them sooner.
 *
 * A config plugin because `expo prebuild` rewrites MainApplication.kt.
 */
const { withMainApplication } = require('@expo/config-plugins');

const OLD = `    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)`;

const NEW = `    // Locked after a restart (only the prayer alarms run then): wait for the unlock.
    val um = getSystemService(android.os.UserManager::class.java)
    if (um.isUserUnlocked) {
      startReactNative()
    } else {
      val app = this
      androidx.core.content.ContextCompat.registerReceiver(
        this,
        object : android.content.BroadcastReceiver() {
          override fun onReceive(c: android.content.Context, i: android.content.Intent) {
            app.unregisterReceiver(this)
            app.startReactNative()
          }
        },
        android.content.IntentFilter(android.content.Intent.ACTION_USER_UNLOCKED),
        // A system broadcast reaches a not-exported receiver.
        androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED,
      )
    }
  }

  private var reactStarted = false

  private fun startReactNative() {
    if (reactStarted) return
    reactStarted = true
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)`;

const CONF_OLD = `    ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)`;
const CONF_NEW = `    if (reactStarted) ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)`;

module.exports = function withDirectBootSafeApp(config) {
  return withMainApplication(config, (cfg) => {
    const src = cfg.modResults.contents;
    if (src.includes('startReactNative()')) return cfg;
    if (!src.includes(OLD)) {
      throw new Error('withDirectBootSafeApp: MainApplication.onCreate changed shape; update the plugin.');
    }
    cfg.modResults.contents = src.replace(OLD, NEW).replace(CONF_OLD, CONF_NEW);
    return cfg;
  });
};
