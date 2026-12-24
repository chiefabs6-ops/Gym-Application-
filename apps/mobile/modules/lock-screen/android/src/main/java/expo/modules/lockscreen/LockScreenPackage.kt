package expo.modules.lockscreen

import android.app.Activity
import android.content.Context
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/** Re-applies "show over lock screen" when the activity is (re)created, before JS has started. */
class LockScreenPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> =
    listOf(object : ReactActivityLifecycleListener {
      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        if (LockScreenState.load(activity)) LockScreenState.apply(activity, true)
      }
    })
}
