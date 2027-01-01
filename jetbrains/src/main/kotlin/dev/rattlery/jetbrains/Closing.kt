package dev.rattlery.jetbrains

import com.intellij.codeInsight.editorActions.TypedHandlerDelegate
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.project.Project
import com.intellij.psi.PsiFile

private val closers = mapOf('{' to '}', '(' to ')', '[' to ']')

// The IDE's TextMate handler does not see a closer that is the last character of the file, and adds a second one.
class Closing : TypedHandlerDelegate() {
    override fun charTyped(
        c: Char,
        project: Project,
        editor: Editor,
        file: PsiFile,
    ): Result {
        val text = editor.document.charsSequence
        val at = editor.caretModel.offset
        val closed = at == text.length - 1 && text[at] == closers[c]
        return if (closed && file.virtualFile?.extension in sources) Result.STOP else Result.CONTINUE
    }
}
