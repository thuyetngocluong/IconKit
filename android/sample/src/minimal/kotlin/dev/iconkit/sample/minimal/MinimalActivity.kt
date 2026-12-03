package dev.iconkit.sample.minimal

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.iconkit.bootstrap.compose.BootstrapIcons
import dev.iconkit.bootstrap.compose.HeartFill
import dev.iconkit.bootstrap.compose.GeoAlt
import dev.iconkit.bootstrap.compose._0Circle
import dev.iconkit.heroicons.compose.Heroicons
import dev.iconkit.heroicons.compose.mini.Cog6Tooth
import dev.iconkit.heroicons.compose.outline.Heart
import dev.iconkit.heroicons.compose.solid.Bell
import dev.iconkit.lucide.compose.LucideIcons
import dev.iconkit.lucide.compose.Heart
import dev.iconkit.lucide.compose.MapPin
import dev.iconkit.material.compose.MaterialSymbols
import dev.iconkit.material.compose.outlined._3dRotation
import dev.iconkit.material.compose.outlined.Home
import dev.iconkit.material.compose.outlinedfill.Favorite
import dev.iconkit.phosphor.compose.PhosphorIcons
import dev.iconkit.phosphor.compose.duotone.Heart
import dev.iconkit.phosphor.compose.fill.Bell
import dev.iconkit.phosphor.compose.regular.Heart
import dev.iconkit.sample.ViewActivity
import dev.iconkit.solar.compose.SolarIcons
import dev.iconkit.solar.compose.bold.Bell
import dev.iconkit.solar.compose.boldduotone.Heart
import dev.iconkit.solar.compose.linear.Heart
import dev.iconkit.solar.compose.linear.Home2
import dev.iconkit.solar.compose.linear.Settings
import dev.iconkit.tabler.compose.TablerIcons
import dev.iconkit.tabler.compose.filled.Heart
import dev.iconkit.tabler.compose.outline.Bell
import dev.iconkit.tabler.compose.outline.Heart

/**
 * What a real app looks like: it names the few icons it uses, so R8 and the
 * resource shrinker can drop the rest of the (thousands of) icons.
 * Solar: 5 Compose icons in three styles. Lucide: 2 Compose icons (a single-style pack, no style in the name).
 * Heroicons: 3 Compose icons in three styles (each drawn at its own design size: 24, 24 and 20 dp by default).
 * Phosphor: 3 Compose icons in three styles (each drawn on a 256 grid and shown at 24 dp).
 * Tabler: 3 Compose icons in two styles (outline and filled; both are 24 dp by default, and only icons that exist in filled compile there).
 * Bootstrap Icons: 3 Compose icons (a single-style pack drawn at 16 dp; a -fill twin and a name that starts with a digit).
 * Material Symbols: 3 Compose icons in two styles (outlined and outlined-fill, drawn on a 960 grid with a viewBox that starts at 0 -960, shown at 24 dp;
 * `_3dRotation` starts with a digit). The other four styles and the other 23,660 icons are shrunk away.
 * Together with the View screen it references 22 Compose icons and 30 drawables.
 */
class MinimalActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme {
                Scaffold { padding ->
                    Column(Modifier.padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text("Minimal sample", style = MaterialTheme.typography.titleLarge)
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            Icon(SolarIcons.Linear.Heart, null, Modifier.size(32.dp))
                            Icon(SolarIcons.Linear.Home2, null, Modifier.size(32.dp))
                            Icon(SolarIcons.Linear.Settings, null, Modifier.size(32.dp))
                            Icon(SolarIcons.Bold.Bell, null, Modifier.size(32.dp))
                            Icon(SolarIcons.BoldDuotone.Heart, null, Modifier.size(32.dp))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            Icon(LucideIcons.Heart, null, Modifier.size(32.dp))
                            Icon(LucideIcons.MapPin, null, Modifier.size(32.dp))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            Icon(Heroicons.Outline.Heart, null, Modifier.size(32.dp))
                            Icon(Heroicons.Solid.Bell, null, Modifier.size(32.dp))
                            Icon(Heroicons.Mini.Cog6Tooth, null, Modifier.size(32.dp))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            Icon(PhosphorIcons.Regular.Heart, null, Modifier.size(32.dp))
                            Icon(PhosphorIcons.Fill.Bell, null, Modifier.size(32.dp))
                            Icon(PhosphorIcons.Duotone.Heart, null, Modifier.size(32.dp))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            Icon(TablerIcons.Outline.Heart, null, Modifier.size(32.dp))
                            Icon(TablerIcons.Outline.Bell, null, Modifier.size(32.dp))
                            Icon(TablerIcons.Filled.Heart, null, Modifier.size(32.dp))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            Icon(BootstrapIcons.GeoAlt, null, Modifier.size(32.dp))
                            Icon(BootstrapIcons.HeartFill, null, Modifier.size(32.dp))
                            Icon(BootstrapIcons._0Circle, null, Modifier.size(32.dp))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            Icon(MaterialSymbols.Outlined.Home, null, Modifier.size(32.dp))
                            Icon(MaterialSymbols.OutlinedFill.Favorite, null, Modifier.size(32.dp))
                            Icon(MaterialSymbols.Outlined._3dRotation, null, Modifier.size(32.dp))
                        }
                        Button(onClick = { startActivity(Intent(this@MinimalActivity, ViewActivity::class.java)) }) {
                            Text("Open View screen")
                        }
                    }
                }
            }
        }
    }
}
