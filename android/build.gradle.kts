plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.compose) apply false
}

// Convenience aggregates over every icon library (everything except the sample app).
val libraryPaths = provider { subprojects.filter { it.name != "sample" }.map { it.path } }

tasks.register("buildLibraries") {
    group = "iconkit"
    description = "Builds, lints and tests every icon library module."
    dependsOn(libraryPaths.map { paths -> paths.map { "$it:build" } })
}

tasks.register("publishLibraries") {
    group = "iconkit"
    description = "Publishes every icon library to android/build/localRepo (nothing leaves this directory)."
    dependsOn(libraryPaths.map { paths -> paths.map { "$it:publishReleasePublicationToLocalRepoRepository" } })
}
