package dev.rattlery.jetbrains

import com.google.gson.Gson
import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.intellij.notification.NotificationType
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.util.text.StringUtil

internal fun confirmed(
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
    type: NotificationType = NotificationType.INFORMATION,
) {
    notification(text, type).notify(project)
}

internal fun addPackage(
    project: Project,
    args: JsonElement?,
) {
    val name = Messages.showInputDialog(project, "Package, by its full name:", "Add a Package", null)
    if (name.isNullOrBlank()) {
        return
    }
    val packages = JsonArray()
    packages.add(name.trim())
    val ask = JsonObject()
    args.text(FOLDER)?.let { ask.addProperty(FOLDER, it) }
    ask.add("packages", packages)
    server(project, "rattlery.server.add", ask)
}

internal fun server(
    project: Project,
    command: String,
    args: JsonObject,
) {
    execute(project, command, args).whenComplete { reply, failure ->
        ApplicationManager.getApplication().invokeLater {
            if (failure != null) {
                say(project, failure.cause?.message ?: failure.message.orEmpty(), NotificationType.ERROR)
            } else {
                answered(project, command, args, whole(Gson().toJsonTree(reply)))
            }
            redraw(project, null)
        }
    }
}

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
        reply.getAsJsonArray("files").joinToString("\n") {
            "  ${it.text("path").orEmpty()}  ${it.text("size").orEmpty()} bytes"
        }
    val said =
        listOf(
            listOf("name", "version").joinToString(" ") { reply.text(it).orEmpty() } +
                ", ${reply.text("bytes").orEmpty()} bytes",
            files,
            listOfNotNull(reply.text("claims"), reply.text("claims_note")).joinToString(" "),
        ) +
            reply.getAsJsonArray("warnings")?.map { it.asString }.orEmpty() +
            listOf("Nothing was sent", "Nothing was built or proved")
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

private fun answered(
    project: Project,
    command: String,
    args: JsonObject,
    reply: JsonElement,
) {
    val map = reply as? JsonObject
    val error = map?.get("error") as? JsonObject
    when {
        error != null -> {
            val text = listOfNotNull(error.text("message"), error.text("fix")).joinToString(" ")
            say(project, text, NotificationType.ERROR)
        }

        // The comparison has no reply of its own, the view and the lines above the code hold it.
        command == "rattlery.server.comparePromises" -> {
            showView(project, "promises")
        }

        map == null -> {}

        command == "rattlery.server.login" -> {
            login(project, map, args)
        }

        command == "rattlery.server.doctor" -> {
            showText(project, "This machine", checks(map))
        }

        command.endsWith("dryRun") -> {
            dryRun(project, map)
        }

        command.endsWith("ciPreview") -> {
            ciPreview(project, map, args)
        }

        else -> {
            said(command, map)?.let { say(project, it) }
        }
    }
}
