package expo.modules.ringer

import android.app.Activity
import android.content.Context
import android.media.AudioManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Two things JavaScript can't ask Android: is the phone on silent, and may this app use the fast screen mode. */
class RingerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Ringer")

    Function("isLoud") {
      val audio = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      // Media sounds play even on silent or vibrate, so the app checks first.
      audio?.ringerMode == AudioManager.RINGER_MODE_NORMAL
    }

    // Some phones keep new apps at 60 or 90 pictures a second. Asks for 120, or the most the screen has below that.
    Function("fastScreen") {
      appContext.currentActivity?.let { askForFastScreen(it) }
      Unit
    }
  }

  private fun askForFastScreen(activity: Activity) = activity.runOnUiThread {
    val display = if (Build.VERSION.SDK_INT >= 30) activity.display else @Suppress("DEPRECATION") activity.windowManager.defaultDisplay
    val now = display?.mode ?: return@runOnUiThread
    val best = display.supportedModes
      .filter { it.physicalWidth == now.physicalWidth && it.physicalHeight == now.physicalHeight && it.refreshRate <= 121f }
      .maxByOrNull { it.refreshRate } ?: return@runOnUiThread
    activity.window.attributes = activity.window.attributes.apply { preferredDisplayModeId = best.modeId }
  }
}
