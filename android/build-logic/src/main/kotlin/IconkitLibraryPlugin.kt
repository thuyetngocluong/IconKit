import com.android.build.api.dsl.LibraryExtension
import org.gradle.api.Plugin
import org.gradle.api.Project
import org.gradle.api.artifacts.VersionCatalogsExtension
import org.gradle.api.publish.PublishingExtension
import org.gradle.api.publish.maven.MavenPublication
import org.gradle.api.tasks.bundling.Jar
import org.gradle.kotlin.dsl.configure
import org.gradle.kotlin.dsl.create
import org.gradle.kotlin.dsl.getByType
import org.gradle.kotlin.dsl.register
import org.jetbrains.kotlin.gradle.dsl.KotlinAndroidProjectExtension
import org.jetbrains.kotlin.gradle.dsl.KotlinVersion

private fun Project.configureKotlinVersions(language: KotlinVersion) {
    extensions.findByType(KotlinAndroidProjectExtension::class.java)?.compilerOptions {
        languageVersion.set(language)
        apiVersion.set(language)
    }
}

/**
 * Shared setup for every icon library module. The module directory name carries
 * everything: `<pack>-<drawable|compose>-<style>` (or `<pack>-compose-core`), or for a pack whose
 * pack.json lists exactly one style (Lucide) just `<pack>-<drawable|compose>`.
 *
 *  - Maven coordinates: <mavenGroup>:<module name>:<version>
 *  - namespace: <group>.<pack>.<style without separators> (drawable, so R is
 *    <group>.solar.bold.R) or <group>.<pack>.compose[.<style>] (compose).
 *    A single-style pack: <group>.<pack> (drawable) and <group>.<pack>.compose (compose), no style segment.
 *    "Without separators" is naming.flat() of tools/lib/naming.mjs (bold-duotone ->
 *    boldduotone), which the generator uses for the Kotlin packages; both sides are
 *    checked against each other by tools/test/android.test.mjs.
 *  - licence: the generator puts LICENSE and NOTICE under
 *    src/main/resources/META-INF/<group>/<module>/, which AGP packages into classes.jar
 *    of the AAR and into the sources jar (releaseSourcesJar); the path is unique per artifact.
 *  - publishing: release AAR + sources jar into android/build/localRepo
 */
class IconkitLibraryPlugin : Plugin<Project> {
    override fun apply(target: Project) = with(target) {
        val match = Regex("^([a-z][a-z0-9]*)-(drawable|compose)(?:-([a-z0-9-]+))?$").matchEntire(name)
            ?: error("Module '$name' does not match <pack>-<drawable|compose>[-<style|core>]")
        val (pack, kind, styleOrEmpty) = match.destructured
        val moduleName = name
        val config = IconkitConfig.load(rootDir)
        val pkgMeta = IconkitConfig.packMeta(rootDir, pack)
        @Suppress("UNCHECKED_CAST")
        val styleCount = (pkgMeta["styles"] as List<Map<String, Any?>>).size
        val singleStyle = styleCount == 1
        if (singleStyle != styleOrEmpty.isEmpty()) {
            error("Module '$name': pack '$pack' has $styleCount style(s); a single-style pack has <pack>-drawable and <pack>-compose, others <pack>-<kind>-<style>")
        }
        val style = styleOrEmpty

        pluginManager.apply("com.android.library")
        pluginManager.apply("maven-publish")

        group = config.mavenGroup
        version = config.version

        val flatStyle = style.replace("-", "")
        val moduleNamespace = when {
            singleStyle && kind == "drawable" -> "${config.mavenGroup}.$pack"
            singleStyle -> "${config.mavenGroup}.$pack.compose"
            kind == "drawable" -> "${config.mavenGroup}.$pack.$flatStyle"
            style == "core" -> "${config.mavenGroup}.$pack.compose"
            else -> "${config.mavenGroup}.$pack.compose.$flatStyle"
        }

        extensions.configure<LibraryExtension> {
            namespace = moduleNamespace
            compileSdk = 37
            defaultConfig.minSdk = config.minSdk
            // What the module itself needs from the consumer's compileSdk: the API level that has the
            // attributes of the drawables (android:fillType, API 24), i.e. minSdk. It must not default
            // to this build's compileSdk (37). Compose modules additionally inherit whatever the
            // androidx artifacts they depend on require (AGP takes the highest over the whole graph).
            defaultConfig.aarMetadata.minCompileSdk = config.minSdk
            publishing {
                singleVariant("release")
            }
            lint {
                // 1692 generated icons per module: a pure icon library has no
                // use for "unused resource" reports, and consumers decide what to keep.
                disable += setOf("UnusedResources")
            }
        }

        // Kotlin modules (compose, compose-core): compiled for an old language/api version so that apps on an older
        // Kotlin compiler can read the class metadata, and with an explicit kotlin-stdlib minimum (the property
        // kotlin.stdlib.default.dependency=false of gradle.properties turns the implicit one off for all modules,
        // the drawable modules have no Kotlin at all and get none).
        if (kind == "compose") {
            val catalog = extensions.getByType<VersionCatalogsExtension>().named("libs")
            val kotlinMin = catalog.findVersion("kotlinLibMin").get().requiredVersion
            val (major, minor) = kotlinMin.split(".")
            val language = KotlinVersion.fromVersion("$major.$minor")
            dependencies.add("api", "org.jetbrains.kotlin:kotlin-stdlib:$kotlinMin")
            afterEvaluate { configureKotlinVersions(language) }
        }

        // The sources jar is our own task: AGP's withSourcesJar() leaves out src/main/resources, which
        // is where the generator puts LICENSE and NOTICE, and the drawable modules would ship an empty jar.
        val sourcesJar = tasks.register<Jar>("releaseSourcesJar") {
            archiveClassifier.set("sources")
            from(layout.projectDirectory.dir("src/main/kotlin"))
            from(layout.projectDirectory.dir("src/main/res")) { into("res") }
            from(layout.projectDirectory.dir("src/main/resources"))
        }

        @Suppress("UNCHECKED_CAST")
        val licenseMeta = pkgMeta["license"] as Map<String, Any?>
        val artwork = licenseMeta["artwork"] as String // SPDX id, e.g. CC-BY-4.0
        // Further licences that apply to part of the artwork (Lucide: MIT for the icons derived from Feather).
        @Suppress("UNCHECKED_CAST")
        val additionalLicenses = (licenseMeta["additional"] as List<Map<String, Any?>>?).orEmpty()
        val flavour = if (singleStyle) "" else " ($style)"

        afterEvaluate {
            extensions.configure<PublishingExtension> {
                publications {
                    create<MavenPublication>("release") {
                        from(components.getByName("release"))
                        artifact(sourcesJar)
                        groupId = config.mavenGroup
                        artifactId = moduleName
                        version = config.version
                        pom {
                            this.name.set(moduleName)
                            description.set(
                                if (kind == "drawable") "${pkgMeta["displayName"]} icons$flavour as Android VectorDrawable resources"
                                else "${pkgMeta["displayName"]} icons$flavour as Compose ImageVector"
                            )
                            config.project?.repository?.let { url.set(it) }
                            licenses {
                                license {
                                    this.name.set("MIT (code)")
                                    url.set("https://opensource.org/licenses/MIT")
                                }
                                license {
                                    this.name.set("$artwork (artwork, ${licenseMeta["artworkAuthor"]})")
                                    url.set("https://spdx.org/licenses/$artwork.html")
                                }
                                additionalLicenses.forEach { extra ->
                                    license {
                                        this.name.set("${extra["spdx"]} (${extra["scope"]}, ${extra["copyright"]})")
                                        url.set("https://spdx.org/licenses/${extra["spdx"]}.html")
                                    }
                                }
                            }
                            config.project?.let { project ->
                                developers {
                                    developer {
                                        id.set(project.handle)
                                        this.name.set(project.author)
                                        url.set("https://github.com/${project.handle}")
                                    }
                                }
                                scm {
                                    url.set(project.repository)
                                    connection.set("scm:git:${project.repository}.git")
                                    developerConnection.set("scm:git:${project.repository}.git")
                                }
                            }
                        }
                    }
                }
                repositories {
                    maven {
                        this.name = "localRepo"
                        url = uri(rootProject.layout.buildDirectory.dir("localRepo"))
                    }
                }
            }
        }
    }
}
