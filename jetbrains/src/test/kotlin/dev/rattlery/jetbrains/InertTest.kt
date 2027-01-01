package dev.rattlery.jetbrains

import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.progress.EmptyProgressIndicator
import com.intellij.util.io.URLUtil
import org.eclipse.lsp4j.MessageActionItem
import org.eclipse.lsp4j.MessageParams
import org.eclipse.lsp4j.MessageType
import org.eclipse.lsp4j.ShowMessageRequestParams
import org.eclipse.lsp4j.WorkDoneProgressReport
import org.eclipse.lsp4j.jsonrpc.MessageConsumer
import org.eclipse.lsp4j.jsonrpc.messages.Message
import org.eclipse.lsp4j.jsonrpc.messages.ResponseMessage
import java.io.ByteArrayOutputStream
import javax.swing.JTree
import javax.swing.plaf.basic.BasicHTML

private const val LIVE =
    """<a href="https://example.com">go</a> <img src="https://example.com/i.png"> [l](https://example.com)"""

private const val PAGE = """<html><img src="https://example.com/i.png">"""

// What a server says stays text, wherever it ends up.
class InertTest : StandinTestCase() {
    private fun assertText(content: String) {
        assertFalse(content, content.contains('<'))
        assertTrue(content, content.contains("[l]("))
    }

    fun testAMessageStaysText() {
        val shown = notices()
        Client(fixture.project).showMessage(MessageParams(MessageType.Error, LIVE))
        waitFor("the notice") { shown.isNotEmpty() }
        assertText(shown.single().content)
        assertEmpty(shown.single().actions)
    }

    fun testAQuestionStaysText() {
        val shown = notices()
        val asked = ShowMessageRequestParams(listOf(MessageActionItem(PAGE)))
        asked.message = LIVE
        asked.type = MessageType.Info
        Client(fixture.project).showMessageRequest(asked)
        waitFor("the notice") { shown.isNotEmpty() }
        assertText(shown.single().content)
        val button = shown.single().actions.single()
        assertFalse(BasicHTML.isHTMLString(button.templatePresentation.text))
    }

    fun testProgressStaysText() {
        val indicator = EmptyProgressIndicator()
        val report = WorkDoneProgressReport()
        report.message = PAGE
        Progress().onProgressReport(report, indicator)
        assertFalse(indicator.text2.orEmpty(), BasicHTML.isHTMLString(indicator.text2.orEmpty()))
    }

    fun testALogLineHoldsNoLink() {
        val line = unlinked("$LIVE HTTP://example.com www.example.com mailto:a@example.com file:///etc/passwd")
        assertFalse(line, URLUtil.URL_PATTERN.matcher(line).find())
    }

    fun testARefusalArrivesEscaped() {
        val sent = "<a href='https://example.com'>go</a>"
        val body = """{"jsonrpc":"2.0","id":"1","error":{"code":-32603,"message":"$sent"}}"""
        val framed = "Content-Length: ${body.toByteArray().size}\r\n\r\n$body"
        val arrived = mutableListOf<Message>()
        val builder = Features().createLauncherBuilder<RtlyServer>()
        builder
            .setLocalService(Any())
            .setRemoteInterface(RtlyServer::class.java)
            .setInput(framed.byteInputStream())
            .setOutput(ByteArrayOutputStream())
            .wrapMessages { next ->
                MessageConsumer { message ->
                    arrived.add(message)
                    next.consume(message)
                }
            }
        builder.create().startListening().get()
        val refusal = (arrived.single() as ResponseMessage).error.message
        assertFalse(refusal, refusal.contains('<'))
        assertEquals(sent, said(IllegalStateException(refusal)))
    }

    fun testAnOfferedTitleStaysText() {
        val offered = Act()
        offered.title = PAGE
        val node = Node()
        node.acts = listOf(offered)
        val action = View(fixture.project, "packages").actions(node).single()
        assertFalse(BasicHTML.isHTMLString(action.templatePresentation.text))
    }

    fun testARowTooltipStaysText() {
        val node = Node()
        node.tip = PAGE
        val cells = Cells()
        cells.getTreeCellRendererComponent(JTree(), Row(node), false, false, true, 0, false)
        assertFalse(cells.toolTipText, cells.toolTipText.contains("<img"))
    }

    fun testAPageTitleStaysText() {
        showText(fixture.project, PAGE, "text")
        val opened = FileEditorManager.getInstance(fixture.project).openFiles.single()
        assertFalse(opened.name, BasicHTML.isHTMLString(opened.name))
    }
}
