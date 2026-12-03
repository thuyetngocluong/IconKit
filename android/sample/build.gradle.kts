import groovy.json.JsonSlurper

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

// Version and minSdk come from the repository's icons.config.json, like the libraries.
@Suppress("UNCHECKED_CAST")
val iconkitConfig = JsonSlurper().parse(rootDir.parentFile.resolve("icons.config.json")) as Map<String, Any?>
@Suppress("UNCHECKED_CAST")
val iconkitMinSdk = ((iconkitConfig["android"] as Map<String, Any?>)["minSdk"] as Number).toInt()

// The sample shows every configured pack; its modules are listed from packs/<id>/pack.json.
// A pack with several styles (Solar) has a drawable and a compose module per style plus a compose core;
// a single-style pack (Lucide) has just `<pack>-drawable` and `<pack>-compose`.
data class SamplePack(val id: String, val styles: List<String>) {
    val single get() = styles.size == 1
}

// The styles the hand-written screens use: the View screen (ViewActivity, activity_view.xml) takes their drawables and the
// minimal flavor (MinimalActivity) their Compose icons. Every style of every pack is in the gallery flavor regardless.
val sampleScreenStyles = mapOf(
    "solar" to listOf("linear", "bold", "bold-duotone"),
    "heroicons" to listOf("outline", "solid", "mini"),
    "phosphor" to listOf("regular", "fill", "duotone"),
    "tabler" to listOf("outline", "filled"),
    "material" to listOf("outlined", "outlined-fill"),
)

@Suppress("UNCHECKED_CAST")
val samplePacks = (iconkitConfig["packs"] as List<String>).map { id ->
    val meta = JsonSlurper().parse(rootDir.parentFile.resolve("packs/$id/pack.json")) as Map<String, Any?>
    SamplePack(id, (meta["styles"] as List<Map<String, Any?>>).map { it["id"] as String })
}

android {
    namespace = "dev.iconkit.sample"
    compileSdk = 37

    defaultConfig {
        applicationId = "dev.iconkit.sample"
        minSdk = iconkitMinSdk
        targetSdk = 36
        versionCode = 1
        versionName = iconkitConfig["version"] as String
    }

    // gallery: every icon of every style, through a generated index (so nothing can be shrunk).
    // minimal: references a handful of icons statically, which is what a real app looks like.
    flavorDimensions += "content"
    productFlavors {
        create("gallery") { dimension = "content" }
        create("minimal") {
            dimension = "content"
            applicationIdSuffix = ".minimal"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // The sample is only ever installed locally, so the debug key is good enough.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        compose = true
    }
}

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.core.ktx)
    implementation(libs.material)

    for (pack in samplePacks) {
        val id = pack.id
        if (pack.single) {
            // The View screen (every flavor) uses a few drawables of the pack; the minimal flavor names a few Compose icons.
            implementation(project(":$id-drawable"))
            "minimalImplementation"(project(":$id-compose"))
            "galleryImplementation"(project(":$id-compose"))
        } else {
            // The View screen (every flavor) uses three drawable styles and the minimal flavor names the same three
            // in Compose (hand-written: ViewActivity, activity_view.xml, MinimalActivity).
            val screenStyles = sampleScreenStyles[id] ?: error("sampleScreenStyles has no entry for the multi-style pack $id")
            for (style in screenStyles) require(style in pack.styles) { "sampleScreenStyles: $id has no style $style" }
            implementation(project(":$id-compose-core"))
            for (style in screenStyles) {
                implementation(project(":$id-drawable-$style"))
                "minimalImplementation"(project(":$id-compose-$style"))
            }

            // The gallery lists every style of the pack.
            for (style in pack.styles) {
                "galleryImplementation"(project(":$id-compose-$style"))
                "galleryImplementation"(project(":$id-drawable-$style"))
            }
        }
    }
}
