plugins {
    `kotlin-dsl`
}

dependencies {
    compileOnly(libs.agp)
    compileOnly(libs.kgp) // only to pin languageVersion / apiVersion of the Kotlin modules
}

gradlePlugin {
    plugins {
        register("iconkitLibrary") {
            id = "iconkit.library"
            implementationClass = "IconkitLibraryPlugin"
        }
    }
}
