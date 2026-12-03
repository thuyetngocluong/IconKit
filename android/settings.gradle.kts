import groovy.json.JsonSlurper

pluginManagement {
    includeBuild("build-logic")
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "iconkit-android"

// Modules follow the icon packs: for every pack in icons.config.json there is one
// drawable and one compose module per style (packs/<id>/pack.json) plus a compose core.
// A pack with exactly one style (Lucide) has just `<pack>-drawable` and `<pack>-compose`.
val repoRoot = settings.rootDir.parentFile
@Suppress("UNCHECKED_CAST")
val config = JsonSlurper().parse(repoRoot.resolve("icons.config.json")) as Map<String, Any?>

@Suppress("UNCHECKED_CAST")
val packIds = config["packs"] as List<String>

for (pack in packIds) {
    @Suppress("UNCHECKED_CAST")
    val meta = JsonSlurper().parse(repoRoot.resolve("packs/$pack/pack.json")) as Map<String, Any?>
    @Suppress("UNCHECKED_CAST")
    val styles = (meta["styles"] as List<Map<String, Any?>>).map { it["id"] as String }
    if (styles.size == 1) {
        include(":$pack-drawable")
        include(":$pack-compose")
        continue
    }
    include(":$pack-compose-core")
    for (style in styles) {
        include(":$pack-drawable-$style")
        include(":$pack-compose-$style")
    }
}

include(":sample")
