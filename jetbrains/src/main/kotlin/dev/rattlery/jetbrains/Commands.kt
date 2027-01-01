package dev.rattlery.jetbrains

import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.ide.CopyPasteManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.util.text.StringUtil
import com.redhat.devtools.lsp4ij.commands.LSPCommand
import com.redhat.devtools.lsp4ij.commands.LSPCommandAction
import java.awt.datatransfer.StringSelection
import java.net.URI
import java.nio.file.Path

private val jobs = mapOf("rattlery.run" to "run", "rattlery.build" to "build", "rattlery.runTests" to "test")

internal fun JsonElement?.text(name: String): String? =
    (this as? JsonObject)?.get(name)?.takeIf { it.isJsonPrimitive }?.asString

private fun folderOf(
    project: Project,
    args: JsonElement?,
): Path? =
    args.text("folder")?.let { Path.of(URI(it)) } ?: project.basePath?.let { Path.of(it) }

private fun job(
    project: Project,
    command: String,
    args: JsonElement?,
) {
    val folder = folderOf(project, args) ?: return
    run(project, jobs.getValue(command), args.text("target").orEmpty(), folder)
}

class LensAction : LSPCommandAction() {
    override fun commandPerformed(
        command: LSPCommand,
        e: AnActionEvent,
    ) {
        val project = e.project ?: return
        if (command.command in jobs) {
            job(project, command.command, command.getArgumentAt(0, JsonObject::class.java))
        } else {
            showGoals(project)
        }
    }
}

private fun confirmed(
    project: Project,
    question: String,
): Boolean =
    Messages.showYesNoDialog(
        project,
        StringUtil.escapeXmlEntities(question),
        "Rattlery",
        Messages.getQuestionIcon(),
    ) == Messages.YES

private fun say(
    project: Project,
    text: String,
) {
    notification(text).notify(project)
}

private fun addPackage(
    project: Project,
    args: JsonElement?,
) {
    val name = Messages.showInputDialog(project, "Package, by its full name:", "Add a Package", null)
    if (name.isNullOrBlank()) {
        return
    }
    val ask =
        JsonObject().apply {
            args.text("folder")?.let { addProperty("folder", it) }
            add("packages", com.google.gson.JsonArray().apply { add(name.trim()) })
        }
    server(project, "rattlery.server.add", ask)
}

private fun server(
    project: Project,
    command: String,
    args: JsonObject,
) {
    execute(project, command, args).whenComplete { reply, failure ->
        ApplicationManager.getApplication().invokeLater {
            if (failure != null) {
                say(project, failure.cause?.message ?: failure.message.orEmpty())
            } else if (reply != null) {
                answered(project, command, args, com.google.gson.Gson().toJsonTree(reply))
            }
            redraw(project, null)
        }
    }
}

private fun strings(
    reply: JsonObject,
    name: String,
): List<String> = reply.get(name)?.takeIf { it.isJsonArray }?.asJsonArray?.map { it.asString }.orEmpty()

private fun login(
    project: Project,
    reply: JsonObject,
    args: JsonObject,
) {
    val uri = reply.text("uri") ?: return
    if (confirmed(project, "Enter the code ${reply.text("code").orEmpty()} at $uri. Open that page?")) {
        server(project, "rattlery.server.loginOpen", args)
    }
}

private fun dryRun(
    project: Project,
    reply: JsonObject,
) {
    val files =
        reply.getAsJsonArray("files").joinToString("\n") { "  ${it.text("path")}  ${it.text("size")} bytes" }
    val said =
        listOf(
            "${reply.text("name")} ${reply.text("version")}, ${reply.text("bytes")} bytes",
            files,
            listOfNotNull(reply.text("claims"), reply.text("claims_note")).joinToString(" "),
        ) + strings(reply, "warnings") + listOf("Nothing was sent", "Nothing was built or proved")
    showText(project, "Publish dry run", said.filter { it.isNotBlank() }.joinToString("\n"))
}

private fun ciPreview(
    project: Project,
    reply: JsonObject,
    args: JsonObject,
) {
    val file = reply.text("file") ?: return
    showText(project, file, reply.text("text").orEmpty())
    if (confirmed(project, "Write $file and rattlery.json?")) {
        server(project, "rattlery.server.ciWrite", args)
    }
}

private fun summary(reply: JsonObject): String {
    val changes =
        listOf("added" to "Added", "removed" to "Removed", "updated" to "Updated").mapNotNull { (key, word) ->
            reply.get(key)?.takeIf { it.isJsonArray && it.asJsonArray.size() > 0 }?.let { list ->
                "$word " + list.asJsonArray.joinToString { it.text("name") ?: it.toString().trim('"') }
            }
        }
    return (changes + strings(reply, "lines") + strings(reply, "warnings")).joinToString("\n")
}

private fun answered(
    project: Project,
    command: String,
    args: JsonObject,
    reply: JsonElement,
) {
    val map = reply as? JsonObject ?: return
    val error = map.get("error") as? JsonObject
    when {
        error != null -> say(project, listOfNotNull(error.text("message"), error.text("fix")).joinToString(" "))
        command == "rattlery.server.login" -> login(project, map, args)
        command.endsWith("dryRun") -> dryRun(project, map)
        command.endsWith("ciPreview") -> ciPreview(project, map, args)
        else -> summary(map).takeIf { it.isNotBlank() }?.let { say(project, it) }
    }
}

private fun openPage(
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

private fun copy(args: JsonElement?) {
    val goal = args?.takeIf { it.isJsonPrimitive }?.asString ?: return
    CopyPasteManager.getInstance().setContents(StringSelection(goal))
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
        "rattlery.addPackage" -> addPackage(project, act.args)
        in jobs -> job(project, act.command, act.args)
        "rattlery.showGoals" -> showGoals(project)
        "rattlery.pinGoals" -> pinGoals(project)
        "rattlery.copyGoal" -> copy(act.args)
        "rattlery.openPage" -> openPage(project, act.args)
        else ->
            if (act.command.startsWith("rattlery.server.")) {
                server(project, act.command, act.args as? JsonObject ?: JsonObject())
            }
    }
}
