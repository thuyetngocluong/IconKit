package dev.iconkit.sample

import android.os.Bundle
import android.widget.ImageView
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import dev.iconkit.bootstrap.R as Bootstrap
import dev.iconkit.heroicons.outline.R as HeroiconsOutline
import dev.iconkit.lucide.R as Lucide
import dev.iconkit.material.outlinedfill.R as MaterialOutlinedFill
import dev.iconkit.phosphor.regular.R as PhosphorRegular
import dev.iconkit.solar.bold.R as SolarBold
import dev.iconkit.tabler.outline.R as TablerOutline

/**
 * The View/XML screen. Most icons come from the layout (`@drawable/solar_..._<style>`, `@drawable/heroicons_..._<style>`, `@drawable/lucide_...`, `@drawable/phosphor_..._<style>`, `@drawable/tabler_..._<style>`, `@drawable/bootstrap_...`, `@drawable/material_..._<style>`);
 * the ones in [R.id.fromCode], [R.id.heroiconsFromCode], [R.id.lucideFromCode], [R.id.phosphorFromCode], [R.id.tablerFromCode] and [R.id.bootstrapFromCode] and [R.id.materialFromCode] are set from Kotlin through the module's own R class.
 */
class ViewActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContentView(R.layout.activity_view)

        // Edge-to-edge: keep the content out of the status and navigation bars.
        val root = findViewById<android.view.View>(R.id.root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.updatePadding(top = bars.top, bottom = bars.bottom, left = bars.left, right = bars.right)
            insets
        }

        findViewById<ImageView>(R.id.fromCode).setImageResource(SolarBold.drawable.solar_bell_bold)
        findViewById<ImageView>(R.id.heroiconsFromCode).setImageResource(HeroiconsOutline.drawable.heroicons_bell_outline)
        findViewById<ImageView>(R.id.lucideFromCode).setImageResource(Lucide.drawable.lucide_bell)
        findViewById<ImageView>(R.id.phosphorFromCode).setImageResource(PhosphorRegular.drawable.phosphor_bell_regular)
        findViewById<ImageView>(R.id.tablerFromCode).setImageResource(TablerOutline.drawable.tabler_bell_outline)
        findViewById<ImageView>(R.id.bootstrapFromCode).setImageResource(Bootstrap.drawable.bootstrap_bell_fill)
        findViewById<ImageView>(R.id.materialFromCode).setImageResource(MaterialOutlinedFill.drawable.material_favorite_outlined_fill)
    }
}
