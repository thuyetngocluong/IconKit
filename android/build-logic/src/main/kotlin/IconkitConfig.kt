import groovy.json.JsonSlurper
import java.io.File

/** Values from the repository's icons.config.json, the single source of truth. */
class IconkitConfig(
    val version: String,
    val mavenGroup: String,
    val minSdk: Int,
    val packs: List<String>,
    /** "project" of icons.config.json: where the project lives, for POM metadata only (url, scm, developer). Null when absent. */
    val project: Project?,
) {
    /** author is the display name ("Zoro4rk"); handle is the owner segment of the repository URL (https://github.com/<handle>/<repo>), the developer id and profile. */
    class Project(val repository: String, val author: String) {
        val handle: String = repository.removePrefix("https://").split("/")[1]
    }

    companion object {
        @Suppress("UNCHECKED_CAST")
        fun load(androidRoot: File): IconkitConfig {
            val json = JsonSlurper().parse(androidRoot.parentFile.resolve("icons.config.json")) as Map<String, Any?>
            return IconkitConfig(
                version = json["version"] as String,
                mavenGroup = json["mavenGroup"] as String,
                minSdk = ((json["android"] as Map<String, Any?>)["minSdk"] as Number).toInt(),
                packs = json["packs"] as List<String>,
                project = (json["project"] as Map<String, Any?>?)?.let { Project(it["repository"] as String, it["author"] as String) },
            )
        }

        @Suppress("UNCHECKED_CAST")
        fun packMeta(androidRoot: File, pack: String): Map<String, Any?> =
            JsonSlurper().parse(androidRoot.parentFile.resolve("packs/$pack/pack.json")) as Map<String, Any?>
    }
}
