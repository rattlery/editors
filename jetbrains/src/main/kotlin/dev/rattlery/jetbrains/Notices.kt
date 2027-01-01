package dev.rattlery.jetbrains

import com.intellij.ide.BrowserUtil
import com.intellij.notification.Notification
import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.extensions.PluginDescriptor
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.FileEditorManagerListener
import com.intellij.openapi.fileTypes.FileTypeManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Key
import com.intellij.openapi.util.text.StringUtil
import com.intellij.openapi.vfs.VirtualFile
import javax.swing.plaf.basic.BasicHTML

private val greeted = Key.create<Boolean>("rattlery.greeted")

private val sharedTypes = setOf("textmate", "PLAIN_TEXT", "UNKNOWN")

internal val sources = setOf("rt", "rti", "antt")

// Other plugins with a file type of their own for Rattle files.
internal fun owners(): List<PluginDescriptor> =
    sources
        .asSequence()
        .map { FileTypeManager.getInstance().getFileTypeByFileName("file.$it") }
        .filterNot { it.name in sharedTypes }
        .mapNotNull { pluginOf(it.javaClass) }
        .distinct()
        .filter { !it.isBundled && it.pluginId != pluginId }
        .toList()

// Swing renders a button, menu or tab text that starts with <html>. A zero width space in front keeps it text.
internal fun inert(text: String): String = if (BasicHTML.isHTMLString(text)) "\u200B$text" else text

internal fun notification(
    text: String,
    type: NotificationType = NotificationType.INFORMATION,
): Notification =
    NotificationGroupManager
        .getInstance()
        .getNotificationGroup("Rattlery")
        .createNotification("Rattlery", StringUtil.escapeXmlEntities(text), type)

internal fun Notification.action(
    title: String,
    run: () -> Unit,
): Notification =
    addAction(
        NotificationAction.createSimpleExpiring(title) { run() },
    )

private fun missing(project: Project) {
    val chosen = Settings.options().path.trim()
    if (chosen.isNotEmpty()) {
        notification(
            "$chosen is not an rtly that serves editors. Update it with \"rtly self update\" or clear the setting.",
            NotificationType.WARNING,
        ).notify(project)
        return
    }
    notification(
        "rtly was not found. Without it you get colours only. Installing runs the script from rattlery.dev.",
    ).action("Install rtly") { install(project) }
        .action("How to get it") { BrowserUtil.browse("https://rattlery.dev/getting-started") }
        .notify(project)
}

private fun choose(
    project: Project,
    answer: String,
) {
    Settings.options().naming = answer
    if (answer == YES) {
        restartServer(project)
    }
}

private fun consent(project: Project) {
    notification(
        "May rtly tell the Rattlery registry you use a JetBrains IDE, and which versions?",
    ).action("Yes") { choose(project, YES) }
        .action("No") { choose(project, NO) }
        .notify(project)
}

private fun tellOfOthers(project: Project) {
    val others = owners()
    val choices = ProjectChoices.forProject(project)
    val settled = Settings.options().codeSupport != AUTO || choices.useAll || choices.othersSaid
    if (others.isEmpty() || settled) {
        return
    }
    choices.othersSaid = true
    notification(
        "${others.joinToString(" and ") { it.name }} also handles Rattle files. Rattlery leaves the code to it: " +
            "errors, hover, completion, navigation and the Run and Test lines. Packages stay with Rattlery. " +
            "Fine keeps it that way and changes nothing.",
    ).action("Use Rattlery for all") {
        choices.useAll = true
        restartServer(project)
    }.action("Fine") {}
        .notify(project)
}

// Once per open project, and never before it is trusted, since the search for rtly starts it.
internal fun greet(project: Project) {
    if (!trusted(project) || project.getUserData(greeted) == true) {
        return
    }
    project.putUserData(greeted, true)
    ApplicationManager.getApplication().executeOnPooledThread {
        tellOfOthers(project)
        when {
            serving() == null -> missing(project)
            Settings.options().naming == UNASKED -> consent(project)
        }
    }
}

class Greeting : FileEditorManagerListener {
    override fun fileOpened(
        source: FileEditorManager,
        file: VirtualFile,
    ) {
        if (file.extension in sources || file.name == "rtly.toml") {
            greet(source.project)
        }
    }
}
