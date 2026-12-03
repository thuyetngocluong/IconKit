package dev.iconkit.sample.gallery

import android.content.Intent
import android.graphics.Color as AndroidColor
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.ui.platform.LocalContext
import dev.iconkit.sample.ViewActivity
import dev.iconkit.sample.gallery.generated.galleryPacks

/**
 * Compose gallery over every icon. Optional intent extras make screenshots deterministic:
 *   pack (id), style (id), query, mode (compose|drawable), tint (#RRGGBB), size (dp), detail (icon name).
 */
class GalleryActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val initial = GalleryInitialState(
            packId = intent.getStringExtra("pack"),
            styleId = intent.getStringExtra("style"),
            query = intent.getStringExtra("query").orEmpty(),
            drawableMode = intent.getStringExtra("mode") == "drawable",
            tint = intent.getStringExtra("tint")?.let { runCatching { AndroidColor.parseColor(it) }.getOrNull() },
            sizeDp = intent.getIntExtra("size", 32).coerceIn(MIN_SIZE_DP, MAX_SIZE_DP), // an odd extra must not crash the grid
            detail = intent.getStringExtra("detail"),
        )
        setContent {
            val context = LocalContext.current
            val dark = isSystemInDarkTheme()
            val colors = when {
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
                    if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
                dark -> darkColorScheme()
                else -> lightColorScheme()
            }
            MaterialTheme(colorScheme = colors) {
                Surface(color = MaterialTheme.colorScheme.background) {
                    GalleryScreen(
                        packs = galleryPacks,
                        initial = initial,
                        onOpenViewScreen = { startActivity(Intent(this, ViewActivity::class.java)) },
                    )
                }
            }
        }
    }
}

/** Bounds of the `size` intent extra (dp); the in-app slider covers 16..64. */
private const val MIN_SIZE_DP = 8
private const val MAX_SIZE_DP = 256

class GalleryInitialState(
    val packId: String?,
    val styleId: String?,
    val query: String,
    val drawableMode: Boolean,
    val tint: Int?,
    val sizeDp: Int,
    val detail: String?,
)
