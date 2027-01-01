package dev.rattlery.jetbrains

import com.google.gson.JsonObject
import com.intellij.openapi.actionSystem.IdeActions
import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.components.service
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.testFramework.PlatformTestUtil
import com.intellij.testFramework.UsefulTestCase
import com.intellij.testFramework.fixtures.CodeInsightTestFixture
import com.intellij.testFramework.fixtures.IdeaTestFixtureFactory
import com.redhat.devtools.lsp4ij.LanguageServerItem
import com.redhat.devtools.lsp4ij.LanguageServerManager
import com.redhat.devtools.lsp4ij.features.rename.LSPRenameUnitTestMode
import org.eclipse.lsp4j.HoverParams
import org.eclipse.lsp4j.Position
import org.eclipse.lsp4j.ReferenceContext
import org.eclipse.lsp4j.ReferenceParams
import org.eclipse.lsp4j.RenameParams
import org.eclipse.lsp4j.TextDocumentIdentifier
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.util.concurrent.CompletableFuture
import javax.swing.tree.DefaultMutableTreeNode

private const val SLOW_SECONDS = 420
private const val HOVER_TRIES = 120
private const val PAUSE_MILLIS = 1_000L
private const val TRACE = 8

private const val USE = """
pub fn twice(a: u8) -> u8 {
    brighter(a, a)
}
"""

// The real rtly on a project with a real lock file. Runs only where CI made both.
class RealTest : UsefulTestCase() {
    private lateinit var fixture: CodeInsightTestFixture
    private lateinit var source: VirtualFile
    private val said = mutableListOf<String>()
    private val failed = mutableListOf<String>()

    override fun setUp() {
        super.setUp()
        val factory = IdeaTestFixtureFactory.getFixtureFactory()
        fixture = factory.createCodeInsightFixture(factory.createFixtureBuilder("real", true).fixture)
        fixture.setUp()
        Settings.options().path = System.getenv("RATTLERY_REAL_RTLY")
        Settings.options().naming = NO
        val seed = Path.of(System.getenv("RATTLERY_REAL_PROJECT"))
        val base = Path.of(checkNotNull(fixture.project.basePath))
        copy(seed, base)
        source =
            checkNotNull(LocalFileSystem.getInstance().refreshAndFindFileByNioFile(base.resolve("src/lib.rt")))
        fixture.openFileInEditor(source)
        fixture.editor.document.let { document ->
            WriteCommandAction.runWriteCommandAction(fixture.project) {
                document.insertString(document.textLength, USE)
            }
            FileDocumentManager.getInstance().saveDocument(document)
        }
    }

    // The build folders of Bazel are links, and rtly sees the project as a user has it only with links.
    private fun copy(
        from: Path,
        to: Path,
    ) = Files.walk(from).use { paths ->
        paths.forEach { path ->
            val made = to.resolve(from.relativize(path).toString())
            if (Files.isDirectory(path, LinkOption.NOFOLLOW_LINKS)) {
                Files.createDirectories(made)
            } else {
                Files.copy(path, made, LinkOption.NOFOLLOW_LINKS, StandardCopyOption.REPLACE_EXISTING)
            }
        }
    }

    override fun tearDown() {
        try {
            LanguageServerManager
                .getInstance(fixture.project)
                .stop(SERVER_ID, LanguageServerManager.StopOptions().setWillDisable(false))
            Settings.options().path = ""
            Settings.options().naming = UNASKED
            fixture.tearDown()
        } finally {
            super.tearDown()
        }
    }

    private fun <T> await(future: CompletableFuture<T>): T {
        waitFor("the answer", future::isDone)
        return future.get()
    }

    private fun waitFor(
        what: String,
        done: () -> Boolean,
    ) = runCatching { PlatformTestUtil.waitWithEventsDispatching("waiting for $what", done, SLOW_SECONDS) }
        .onFailure { said.add(stuck()) }
        .getOrThrow()

    private fun server(): LanguageServerItem =
        checkNotNull(await(LanguageServerManager.getInstance(fixture.project).getLanguageServer(SERVER_ID)))

    private fun offsetOf(word: String): Int =
        fixture.editor.document.text
            .lastIndexOf(word) +
            1

    private fun report(
        what: String,
        answer: Any,
    ) {
        said.add("$what: $answer")
    }

    // One failed answer does not hide the others, since a run in CI is slow.
    private fun attempt(check: () -> Unit) {
        runCatching(check).onFailure { broken ->
            failed.add(
                broken
                    .stackTraceToString()
                    .lineSequence()
                    .take(TRACE)
                    .joinToString("\n"),
            )
        }
    }

    private fun address() = TextDocumentIdentifier(source.toNioPath().toUri().toString())

    // rtly hears of the open file some time after it started, and has no hover before.
    private fun checkHover() {
        val at = fixture.editor.offsetToLogicalPosition(offsetOf("join_nibbles"))
        val asked = HoverParams(address(), Position(at.line, at.column))
        var tries = 0
        var answered = await(server().server.textDocumentService.hover(asked))
        while (answered == null && tries < HOVER_TRIES) {
            PlatformTestUtil.dispatchAllEventsInIdeEventQueue()
            Thread.sleep(PAUSE_MILLIS)
            answered = await(server().server.textDocumentService.hover(asked))
            tries++
        }
        report("hover of rtly after $tries tries", checkNotNull(answered).toString())
        val hover = hoverAt(fixture, offsetOf("join_nibbles"))
        report("hover", hover)
        assertTrue(hover, hover.contains("join_nibbles"))
    }

    private fun checkUses() {
        val place = fixture.editor.offsetToLogicalPosition(offsetOf("brighter"))
        val uses =
            ReferenceParams(
                address(),
                Position(place.line, place.column),
                ReferenceContext(true),
            )
        val found = await(server().server.textDocumentService.references(uses))
        report("uses", found.map { it.range.start.line })
        assertEquals(found.toString(), 2, found.size)
    }

    private fun checkCompletion() {
        fixture.editor.caretModel.moveToOffset(offsetOf("brighter(a, a)") - 1 + "br".length)
        val offered = fixture.completeBasic()?.map { it.lookupString }
        val line =
            fixture.editor.document.text
                .lineSequence()
                .first { it.startsWith("    br") }
        val completed = offered?.joinToString() ?: line
        report("completion", completed)
        assertTrue(completed, offered?.contains("brighter") ?: line.startsWith("    brighter"))
    }

    private fun checkRename() {
        LSPRenameUnitTestMode.set(
            object : LSPRenameUnitTestMode.LSPRenameUnitTestModeHandler {
                override fun showErrorHint(errorHintText: String?) = fail(errorHintText)

                override fun showRenameRefactoringDialog(renameParams: RenameParams) {
                    renameParams.newName = "lighter"
                }
            },
        )
        fixture.editor.caretModel.moveToOffset(offsetOf("brighter"))
        fixture.performEditorAction(IdeActions.ACTION_RENAME)
        waitFor("the rename") {
            fixture.editor.document.text
                .contains("    lighter(a, a)")
        }
        report("rename", fixture.editor.document.text)
        assertTrue(
            fixture.editor.document.text
                .contains("pub fn lighter("),
        )
    }

    private fun checkWarnings() {
        val args = JsonObject().apply { addProperty("folder", address().uri) }
        await(execute(fixture.project, "rattlery.server.check", args))
        var warned = emptyList<String>()
        waitFor("the warnings of the compiler") {
            warned = fixture.doHighlighting().mapNotNull { it.description }
            warned.any { "goal" in it }
        }
        report("warnings", warned.toString())
    }

    private fun rowsOf(view: View): List<String> =
        view.root
            .preorderEnumeration()
            .toList()
            .mapNotNull { nodeOf(it as DefaultMutableTreeNode) }
            .map { "${it.label} | ${it.detail.orEmpty()}" }

    private fun checkViews() {
        listOf("packages", "contracts", "promises", "goals", "publish").forEach { id ->
            // As the tool window holds it, so the view is redrawn when rtly says it changed.
            val view = View(fixture.project, id)
            fixture.project
                .service<Panels>()
                .views
                .add(view)
            view.refresh()
            waitFor("the $id view") {
                if (id == "packages") {
                    rowsOf(view).any { "github.com/rattlery/hex" in it }
                } else {
                    view.root.childCount > 0 || view.text.isNotEmpty()
                }
            }
            val rows = rowsOf(view)
            report("view $id", "${view.text} $rows")
            if (id == "packages") {
                assertTrue(rows.toString(), rows.any { "github.com/rattlery/hex" in it && "0.3.4" in it })
            }
        }
    }

    private fun checkDefinition() {
        fixture.editor.caretModel.moveToOffset(offsetOf("join_nibbles"))
        fixture.performEditorAction(IdeActions.ACTION_GOTO_DECLARATION)
        val editors = FileEditorManager.getInstance(fixture.project)
        var target = ""
        waitFor("the definition in the package") {
            target =
                editors.selectedFiles
                    .firstOrNull()
                    ?.path
                    .orEmpty()
            target.isNotEmpty() && target != source.path
        }
        report("definition", target)
        assertTrue(target, "hex" in target)
    }

    fun testRealRtly() {
        server()
        attempt(::checkHover)
        attempt(::checkUses)
        attempt(::checkCompletion)
        attempt(::checkRename)
        attempt(::checkViews)
        attempt(::checkWarnings)
        attempt(::checkDefinition)
        val report = Path.of(System.getProperty("rattlery.real"))
        Files.createDirectories(report.parent)
        Files.writeString(report, (said + failed).joinToString("\n") + "\n")
        assertTrue(failed.joinToString("\n"), failed.isEmpty())
    }
}
