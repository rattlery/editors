package dev.rattlery.screens

import com.intellij.openapi.actionSystem.impl.SimpleDataContext
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.editor.actionSystem.TypedAction
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.project.Project
import java.nio.file.Files
import java.nio.file.Path

private const val HEAD = "fn a() "

private data class Typing(
    val before: String,
    val after: String,
    val typed: String,
)

private val cases =
    listOf(
        Typing(HEAD, "", "{"),
        Typing(HEAD, "", "{}"),
        Typing(HEAD, "}", "{"),
        Typing(HEAD, "\n", "{}"),
    )

private fun shown(text: String): String = text.replace("\n", "\\n")

// Types into files that end where the caret is, and writes down what each document holds then.
internal fun braces(
    project: Project,
    folder: Path,
    open: (String) -> Editor,
) {
    val found =
        listOf("rt", "swift").flatMap { extension -> typed(project, extension, open) }
    Files.write(folder.resolve("braces.txt"), found)
}

// A Swift file is TextMate's too and has no server, so it shows what the IDE does by itself.
private fun typed(
    project: Project,
    extension: String,
    open: (String) -> Editor,
): List<String> =
    cases.mapIndexed { index, case ->
        val name = "brace$index.$extension"
        Files.writeString(Path.of(checkNotNull(project.basePath), name), case.before + case.after)
        val editor = open(name)
        pause()
        val text =
            onScreen(ModalityState.nonModal()) {
                editor.caretModel.moveToOffset(case.before.length)
                val context = SimpleDataContext.getProjectContext(project)
                case.typed.forEach { TypedAction.getInstance().actionPerformed(editor, it, context) }
                FileDocumentManager.getInstance().saveDocument(editor.document)
                editor.document.text
            }
        "$extension: ${shown(case.before)}|${shown(case.after)} typed ${case.typed} gives ${shown(text)}"
    }
