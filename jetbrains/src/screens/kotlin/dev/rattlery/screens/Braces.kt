package dev.rattlery.screens

import com.intellij.openapi.actionSystem.impl.SimpleDataContext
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
        cases.mapIndexed { index, case ->
            val name = "brace$index.rt"
            Files.writeString(Path.of(checkNotNull(project.basePath), name), case.before + case.after)
            val editor = open(name)
            pause()
            val text =
                onScreen {
                    editor.caretModel.moveToOffset(case.before.length)
                    val context = SimpleDataContext.getProjectContext(project)
                    case.typed.forEach { TypedAction.getInstance().actionPerformed(editor, it, context) }
                    FileDocumentManager.getInstance().saveDocument(editor.document)
                    editor.document.text
                }
            "${shown(case.before)}|${shown(case.after)} typed ${case.typed} gives ${shown(text)}"
        }
    Files.write(folder.resolve("braces.txt"), found)
}
