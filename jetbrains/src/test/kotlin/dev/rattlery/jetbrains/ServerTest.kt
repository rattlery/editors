package dev.rattlery.jetbrains

import com.intellij.codeInsight.codeVision.CodeVisionState
import com.intellij.codeInsight.codeVision.ui.model.TextCodeVisionEntry
import com.intellij.lang.documentation.ide.IdeDocumentationTargetProvider
import com.intellij.openapi.actionSystem.IdeActions
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.platform.backend.documentation.DocumentationData
import com.intellij.psi.PsiDocumentManager
import com.redhat.devtools.lsp4ij.features.codeLens.LSPCodeLensProvider
import com.redhat.devtools.lsp4ij.features.documentation.LSPDocumentationTarget
import com.redhat.devtools.lsp4ij.features.documentation.LSPPendingHoverDocumentationTarget
import com.redhat.devtools.lsp4ij.features.rename.LSPRenameUnitTestMode
import org.eclipse.lsp4j.RenameParams

class ServerTest : StandinTestCase() {
    fun testHover() {
        open("lib.rt", SOURCE)
        val offset =
            fixture.editor.document.text
                .indexOf("zero")
        val targets =
            IdeDocumentationTargetProvider
                .getInstance(fixture.project)
                .documentationTargets(fixture.editor, fixture.file, offset)
        var shown = ""
        waitFor("the hover") {
            shown =
                targets.joinToString { target ->
                    when (target) {
                        is LSPDocumentationTarget -> {
                            (target.computeDocumentation() as? DocumentationData)?.html.orEmpty()
                        }

                        is LSPPendingHoverDocumentationTarget -> {
                            target.html.orEmpty()
                        }

                        else -> {
                            ""
                        }
                    }
                }
            shown.isNotEmpty()
        }
        assertTrue(shown, shown.contains("clamp"))
    }

    fun testDefinitionMovesTheCaret() {
        open("lib.rt", SOURCE)
        fixture.editor.caretModel.moveToOffset(
            fixture.editor.document.text
                .lastIndexOf("zero") +
                1,
        )
        fixture.performEditorAction(IdeActions.ACTION_GOTO_DECLARATION)
        waitFor("the caret to reach the definition") { fixture.editor.caretModel.logicalPosition.line == 0 }
        assertTrue(logged(), logged().contains("textDocument/definition"))
    }

    fun testUsesAndRename() {
        open("lib.rt", SOURCE)
        fixture.editor.caretModel.moveToOffset(
            fixture.editor.document.text
                .indexOf("zero") +
                1,
        )
        fixture.performEditorAction(IdeActions.ACTION_FIND_USAGES)
        waitFor("the uses to be asked") { logged().contains("textDocument/references") }
        LSPRenameUnitTestMode.set(
            object : LSPRenameUnitTestMode.LSPRenameUnitTestModeHandler {
                override fun showErrorHint(errorHintText: String?) = fail(errorHintText)

                override fun showRenameRefactoringDialog(renameParams: RenameParams) = Unit
            },
        )
        fixture.performEditorAction(IdeActions.ACTION_RENAME)
        PsiDocumentManager.getInstance(fixture.project).commitAllDocuments()
        waitFor("the rename") {
            fixture.editor.document.text
                .contains("pub fn none")
        }
    }

    fun testCompletionAndWarnings() {
        open("lib.rt", SOURCE + "\n".repeat(30))
        waitFor("the warnings of rtly") {
            fixture.doHighlighting().any { it.description?.startsWith("open goal") == true }
        }
        fixture.editor.caretModel.moveToOffset(fixture.editor.document.textLength)
        val offered = fixture.completeBasic().orEmpty().map { it.lookupString }
        assertContainsElements(offered, "clamp", "triangle")
        waitFor("the folds of rtly") {
            fixture.doHighlighting()
            fixture.editor.foldingModel.allFoldRegions.any {
                fixture.editor.document.getLineNumber(it.startOffset) == 5
            }
        }
    }

    fun testHelpInTheManifest() {
        open("lib.rt", SOURCE)
        val path = fixture.project.basePath + "/rtly.toml"
        val manifest = checkNotNull(LocalFileSystem.getInstance().refreshAndFindFileByPath(path))
        fixture.openFileInEditor(manifest)
        waitFor("rtly to hear of the manifest") { logged().contains("rtly.toml") }
        fixture.editor.caretModel.moveToOffset(fixture.editor.document.textLength)
        val offered = fixture.completeBasic().orEmpty().map { it.lookupString }
        assertContainsElements(offered, "clamp")
    }

    fun testRunAndTestLines() {
        open("lib.rt", SOURCE + "\n".repeat(60))
        var titles = emptyList<String>()
        waitFor("the lines above main and tests") {
            val state = background { LSPCodeLensProvider().computeCodeVision(fixture.editor, null) }
            val ready = state as? CodeVisionState.Ready
            titles = ready?.result.orEmpty().mapNotNull { (it.second as? TextCodeVisionEntry)?.text }
            titles.isNotEmpty()
        }
        assertContainsElements(titles, "Test")
    }

    fun testNoEditorNameBeforeAYes() {
        open("lib.rt", SOURCE)
        val started = logged().lines().first { it.contains("\"initialize\"") }
        assertTrue(started, started.contains("\"JetBrains\""))
        assertFalse(started, started.contains("\"stats\""))
        assertFalse(started, started.contains("\"extension\""))
    }

    fun testTheEditorNameAfterAYes() {
        Settings.options().naming = YES
        open("lib.rt", SOURCE)
        val started = logged().lines().first { it.contains("\"initialize\"") }
        assertTrue(started, started.contains("\"stats\":true"))
    }

    fun testUntrustedStartsNothing() {
        trustCheck = { false }
        write("rtly.toml", "dependencies = []\n")
        fixture.openFileInEditor(write("lib.rt", SOURCE))
        fixture.doHighlighting()
        greet(fixture.project)
        assertNull(await(askView(fixture.project, ViewAsk().also { it.id = "packages" })))
        assertFalse(usable(fixture.project))
        assertFalse(ran())
    }
}
