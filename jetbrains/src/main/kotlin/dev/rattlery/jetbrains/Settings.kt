package dev.rattlery.jetbrains

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.intellij.ide.trustedProjects.TrustedProjects
import com.intellij.openapi.components.PersistentStateComponent
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage
import com.intellij.openapi.components.StoragePathMacros
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project

class Options {
    var path = ""
    var codeSupport = AUTO
    var checkOn = "save"
    var checkTimeout = 0
    var checkThreads = 0
    var checkArguments = ""
    var hints = true
    var lint = true
    var prereleases = false
    var offline = false
    var naming = UNASKED
}

internal const val AUTO = "auto"
internal const val UNASKED = "unasked"
internal const val YES = "yes"
internal const val NO = "no"

@Service(Service.Level.APP)
@State(name = "Rattlery", storages = [Storage("rattlery.xml")])
class Settings : PersistentStateComponent<Options> {
    var options = Options()
        private set

    override fun getState(): Options = options

    override fun loadState(state: Options) {
        options = state
    }

    companion object {
        fun options(): Options = service<Settings>().options
    }
}

class Choices {
    var useAll = false
    var othersSaid = false
}

@Service(Service.Level.PROJECT)
@State(name = "Rattlery", storages = [Storage(StoragePathMacros.WORKSPACE_FILE)])
class ProjectChoices : PersistentStateComponent<Choices> {
    var choices = Choices()
        private set

    override fun getState(): Choices = choices

    override fun loadState(state: Choices) {
        choices = state
    }

    companion object {
        fun forProject(project: Project): Choices = project.service<ProjectChoices>().choices
    }
}

// A test replaces it, since a headless IDE trusts every project.
internal var trustCheck: (Project) -> Boolean = TrustedProjects::isProjectTrusted

internal fun trusted(project: Project): Boolean = trustCheck(project)

internal fun serverSettings(project: Project): JsonObject {
    val options = Settings.options()
    val check =
        JsonObject().apply {
            addProperty("on", options.checkOn)
            addProperty("timeout", options.checkTimeout)
            addProperty("threads", options.checkThreads)
            val arguments = JsonArray()
            options.checkArguments
                .lines()
                .filter { it.isNotBlank() }
                .forEach { arguments.add(it.trim()) }
            add("arguments", arguments)
        }
    return JsonObject().apply {
        addProperty("offline", options.offline)
        addProperty("language", if (ProjectChoices.forProject(project).useAll) "on" else options.codeSupport)
        add("check", check)
        addProperty("hints", options.hints)
        addProperty("lint", options.lint)
        addProperty("prereleases", options.prereleases)
    }
}

// rtly names the editor in its request line only with stats set, so nothing here sets it before a yes.
internal fun initializationOptions(project: Project): JsonObject =
    serverSettings(project).apply {
        addProperty("trusted", trusted(project))
        val others = JsonArray()
        owners().forEach { others.add(it.pluginId.idString) }
        add("others", others)
        if (Settings.options().naming == YES) {
            addProperty("stats", true)
            addProperty("extension", pluginOf(Grammar::class.java)?.version)
        }
    }

internal fun environment(): Map<String, String> =
    if (Settings.options().offline) mapOf("RTLY_OFFLINE" to "1") else emptyMap()
