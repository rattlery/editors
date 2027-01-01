package dev.rattlery.jetbrains

import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.ide.CopyPasteManager
import com.intellij.openapi.project.Project
import com.redhat.devtools.lsp4ij.commands.LSPCommand
import com.redhat.devtools.lsp4ij.commands.LSPCommandAction
import java.awt.datatransfer.StringSelection
import java.net.URI
import java.nio.file.Path

internal const val FOLDER = "folder"

private val jobs = mapOf("rattlery.run" to "run", "rattlery.build" to "build", "rattlery.runTests" to "test")

internal fun JsonElement?.text(name: String): String? =
    (this as? JsonObject)?.get(name)?.takeIf { it.isJsonPrimitive }?.asString

private fun folderOf(
    project: Project,
    args: JsonElement?,
): Path? = args.text(FOLDER)?.let { Path.of(URI(it)) } ?: project.basePath?.let { Path.of(it) }

private fun job(
    project: Project,
    command: String,
    args: JsonElement?,
) {
    val folder = folderOf(project, args) ?: return
    run(project, jobs.getValue(command), args.text("target").orEmpty(), folder)
}

// A line above the code or a quick fix, run like the same button of a view.
class LensAction : LSPCommandAction() {
    override fun commandPerformed(
        command: LSPCommand,
        e: AnActionEvent,
    ) {
        val project = e.project ?: return
        val offered = Act()
        offered.command = command.command
        offered.args = command.getArgumentAt(0, JsonElement::class.java)
        act(project, offered)
    }
}

// Runs what a row of a view offers. Only Rattlery's own commands, whatever the server sends.
internal fun act(
    project: Project,
    act: Act,
) {
    if (!act.command.startsWith("rattlery.") || !trusted(project)) {
        return
    }
    val question = act.ask
    if (question != null && !confirmed(project, question)) {
        return
    }
    when (act.command) {
        "rattlery.addPackage" -> {
            addPackage(project, act.args)
        }

        in jobs -> {
            job(project, act.command, act.args)
        }

        "rattlery.showGoals" -> {
            showGoals(project)
        }

        "rattlery.pinGoals" -> {
            pinGoals(project)
        }

        "rattlery.copyGoal" -> {
            copy(act.args)
        }

        "rattlery.openPage" -> {
            openPage(project, act.args)
        }

        else -> {
            if (act.command.startsWith("rattlery.server.")) {
                server(project, act.command, act.args as? JsonObject ?: JsonObject())
            }
        }
    }
}

internal fun openPage(
    project: Project,
    args: JsonElement?,
) {
    val ask =
        ViewAsk().apply {
            id = "page"
            uri = args.text("uri")
            node = args.text("node")
        }
    askView(project, ask).thenAccept { page ->
        if (page != null) {
            ApplicationManager.getApplication().invokeLater {
                showText(project, page.title, page.markdown.orEmpty())
            }
        }
    }
}

internal fun copy(args: JsonElement?) {
    val goal = args?.takeIf { it.isJsonPrimitive }?.asString ?: return
    CopyPasteManager.getInstance().setContents(StringSelection(goal))
}
