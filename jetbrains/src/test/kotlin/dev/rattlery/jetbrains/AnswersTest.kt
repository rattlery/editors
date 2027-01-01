package dev.rattlery.jetbrains

import com.google.gson.JsonParser
import com.intellij.notification.Notification
import com.intellij.notification.NotificationType
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.ui.TestDialog
import com.intellij.openapi.ui.TestDialogManager
import com.intellij.testFramework.PlatformTestUtil
import com.redhat.devtools.lsp4ij.LanguageServerItem
import com.redhat.devtools.lsp4ij.LanguageServerManager
import com.redhat.devtools.lsp4ij.commands.CommandExecutor
import com.redhat.devtools.lsp4ij.commands.LSPCommandContext
import org.eclipse.lsp4j.Command
import javax.swing.tree.DefaultMutableTreeNode

class AnswersTest : StandinTestCase() {
    private lateinit var shown: List<Notification>

    override fun setUp() {
        super.setUp()
        open("lib.rt", SOURCE)
        shown = notices()
    }

    private fun server(): LanguageServerItem =
        checkNotNull(await(LanguageServerManager.getInstance(fixture.project).getLanguageServer(SERVER_ID)))

    // As a click on a line above the code or on a quick fix runs it.
    private fun click(
        command: String,
        arguments: String,
        by: LSPCommandContext.ExecutedBy = LSPCommandContext.ExecutedBy.CODE_LENS,
    ) {
        val args = JsonParser.parseString(arguments)
        val offered = Command(command, command, listOf(args))
        val context = LSPCommandContext(offered, fixture.file, by, fixture.editor, server())
        CommandExecutor.executeCommand(context)
    }

    private fun told(
        text: String,
        type: NotificationType = NotificationType.INFORMATION,
    ) {
        waitFor("a notice of $text") { shown.any { text in it.content && it.type == type } }
    }

    private fun opened(): String =
        FileEditorManager
            .getInstance(fixture.project)
            .openFiles
            .joinToString("\n") { file ->
                file.name +
                    "\n" +
                    FileDocumentManager
                        .getInstance()
                        .getDocument(file)
                        ?.text
                        .orEmpty()
            }

    private fun offered(
        id: String,
        command: String,
    ): Act {
        val view = View(fixture.project, id)
        view.refresh()
        waitFor("the $id view") { view.root.childCount > 0 }
        return view.root
            .depthFirstEnumeration()
            .toList()
            .filterIsInstance<DefaultMutableTreeNode>()
            .mapNotNull { nodeOf(it) }
            .flatMap { node -> node.acts.orEmpty() }
            .first { act -> act.command == command }
    }

    fun testAQuickFixIsAnswered() {
        click("rattlery.server.verify", "{}", LSPCommandContext.ExecutedBy.CODE_ACTION)
        told("done rattlery.server.verify")
    }

    fun testAnAuditNamesItsPackages() {
        click("rattlery.server.audit", "{}")
        told("No problems found in")
    }

    fun testAFailureIsAnError() {
        click("rattlery.server.add", """{"packages": ["broken"]}""")
        told("the registry did not answer", NotificationType.ERROR)
    }

    fun testARefusalIsAnError() {
        click("rattlery.server.fetch", """{"query": "refused"}""")
        told("nothing was run: refused", NotificationType.ERROR)
    }

    fun testAComparisonIsAsked() {
        click("rattlery.server.comparePromises", "{}")
        waitFor("the comparison") { logged().contains("rattlery.server.comparePromises") }
        PlatformTestUtil.dispatchAllEventsInIdeEventQueue()
        assertEmpty(shown.map { it.content })
    }

    fun testViewButtonCompares() {
        act(fixture.project, offered("promises", "rattlery.server.comparePromises"))
        waitFor("the comparison") { logged().contains("rattlery.server.comparePromises") }
    }

    fun testViewButtonDryRuns() {
        act(fixture.project, offered("publish", "rattlery.server.dryRun"))
        waitFor("the dry run") { opened().contains("Nothing was sent") }
        assertTrue(opened(), opened().contains("github.com/rattlery/example 0.1.0, 1843 bytes"))
        assertFalse(logged(), logged().contains("ciWrite"))
    }

    fun testViewButtonShowsWorkflow() {
        TestDialogManager.setTestDialog(TestDialog.NO, testRootDisposable)
        act(fixture.project, offered("publish", "rattlery.server.ciPreview"))
        waitFor("the workflow") { opened().contains("on:") }
        assertFalse(logged(), logged().contains("ciWrite"))
    }

    fun testConditionsAreAsked() {
        val conditions = Act()
        conditions.command = "rattlery.server.conditions"
        act(fixture.project, conditions)
        waitFor("the toggle") { logged().contains("rattlery.server.conditions") }
    }
}
