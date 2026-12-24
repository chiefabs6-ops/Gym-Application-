package expo.modules.lockscreen

import android.app.Activity
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.view.WindowManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Lock-screen workout mode (ROADMAP 2.11). While a workout runs, the app may show over the lock screen (like
 * Maps navigation) so sets can be logged without unlocking. JS renders a restricted screen whenever
 * isLocked() is true. The flag is persisted so a cold start (e.g. tapping the notification) applies it too.
 */
class LockScreenModule : Module() {
  private var receiver: BroadcastReceiver? = null

  private fun keyguard(): KeyguardManager? =
    appContext.reactContext?.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager

  private fun isLocked(): Boolean = keyguard()?.isKeyguardLocked ?: false

  private fun emit() = sendEvent("onLockChange", mapOf("locked" to isLocked()))

  override fun definition() = ModuleDefinition {
    Name("LockScreen")
    Events("onLockChange")

    OnCreate {
      val ctx = appContext.reactContext ?: return@OnCreate
      val r = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = emit()
      }
      val filter = IntentFilter().apply {
        addAction(Intent.ACTION_USER_PRESENT)
        addAction(Intent.ACTION_SCREEN_ON)
        addAction(Intent.ACTION_SCREEN_OFF)
      }
      if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(r, filter, Context.RECEIVER_EXPORTED)
      else ctx.registerReceiver(r, filter)
      receiver = r
    }

    OnDestroy {
      receiver?.let { r -> runCatching { appContext.reactContext?.unregisterReceiver(r) } }
      receiver = null
    }

    OnActivityEntersForeground { emit() }

    Function("setShowWhenLocked") { enabled: Boolean ->
      appContext.reactContext?.let { LockScreenState.save(it, enabled) }
      appContext.currentActivity?.let { a -> a.runOnUiThread { LockScreenState.apply(a, enabled) } }
    }

    Function("isLocked") { isLocked() }

    AsyncFunction("requestUnlock") { promise: Promise ->
      val activity = appContext.currentActivity
      val km = keyguard()
      if (activity == null || km == null || !km.isKeyguardLocked) {
        promise.resolve(!(km?.isKeyguardLocked ?: false))
        return@AsyncFunction
      }
      activity.runOnUiThread {
        km.requestDismissKeyguard(activity, object : KeyguardManager.KeyguardDismissCallback() {
          override fun onDismissSucceeded() { promise.resolve(true); emit() }
          override fun onDismissCancelled() = promise.resolve(false)
          override fun onDismissError() = promise.resolve(false)
        })
      }
    }
  }
}

object LockScreenState {
  private const val PREFS = "gymlog_lock_screen"
  private const val KEY = "show_when_locked"

  fun save(context: Context, enabled: Boolean) =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY, enabled).apply()

  fun load(context: Context): Boolean =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY, false)

  @Suppress("DEPRECATION")
  fun apply(activity: Activity, enabled: Boolean) {
    if (Build.VERSION.SDK_INT >= 27) activity.setShowWhenLocked(enabled)
    else if (enabled) activity.window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
    else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
  }
}
