package dev.rattlery.jetbrains

import com.intellij.openapi.Disposable
import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.DefaultActionGroup
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.editor.EditorFactory
import com.intellij.openapi.editor.event.CaretEvent
import com.intellij.openapi.editor.event.CaretListener
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.OpenFileDescriptor
import com.intellij.openapi.fileTypes.PlainTextFileType
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.SimpleToolWindowPanel
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.util.text.StringUtil
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.openapi.vfs.VirtualFileManager
import com.intellij.openapi.wm.ToolWindow
import com.intellij.openapi.wm.ToolWindowFactory
import com.intellij.openapi.wm.ToolWindowManager
import com.intellij.testFramework.LightVirtualFile
import com.intellij.ui.ColoredTreeCellRenderer
import com.intellij.ui.PopupHandler
import com.intellij.ui.SimpleTextAttributes
import com.intellij.ui.TreeUIHelper
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.components.JBTextArea
import com.intellij.ui.content.ContentFactory
import com.intellij.ui.treeStructure.Tree
import com.intellij.util.Alarm
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import org.eclipse.lsp4j.Position
import java.awt.BorderLayout
import java.awt.Component
import java.awt.event.MouseAdapter
import java.awt.event.MouseEvent
import javax.swing.JPanel
import javax.swing.JTree
import javax.swing.ToolTipManager
import javax.swing.event.TreeExpansionEvent
import javax.swing.event.TreeWillExpandListener
import javax.swing.tree.DefaultMutableTreeNode
import javax.swing.tree.DefaultTreeModel
import javax.swing.tree.TreePath

private const val CARET_MILLIS = 300

private const val NOTE_GAP = 8

private const val NAME = "Rattlery"

private const val GOALS = "goals"

private val viewIds = listOf("packages", "contracts", "promises", GOALS, "publish")

// A page of the server as text, so nothing in it is rendered, linked or fetched.
internal fun showText(
    project: Project,
    title: String,
    text: String,
) {
    val file = LightVirtualFile(title.replace('/', ' '), PlainTextFileType.INSTANCE, text)
    file.isWritable = false
    OpenFileDescriptor(project, file).navigate(true)
}

private fun openAt(
    project: Project,
    node: Node,
) {
    val open = node.open ?: return
    val file = VirtualFileManager.getInstance().findFileByUrl(open.uri) ?: return
    val start = open.range.start
    OpenFileDescriptor(project, file, start.line, start.character).navigate(true)
}

internal fun nodeOf(row: DefaultMutableTreeNode): Node? = (row as? Row)?.node

private class Row(
    val node: Node,
) : DefaultMutableTreeNode(node.label) {
    var asked = false

    init {
        node.children.orEmpty().forEach { add(Row(it)) }
        if (node.more && node.children.isNullOrEmpty()) {
            add(DefaultMutableTreeNode("Loading"))
        }
    }
}

private class Cells : ColoredTreeCellRenderer() {
    override fun customizeCellRenderer(
        tree: JTree,
        value: Any?,
        selected: Boolean,
        expanded: Boolean,
        leaf: Boolean,
        row: Int,
        hasFocus: Boolean,
    ) {
        val node = (value as? Row)?.node
        if (node == null) {
            append((value as? DefaultMutableTreeNode)?.userObject?.toString().orEmpty())
            return
        }
        append(node.label)
        node.detail?.let { append("  $it", SimpleTextAttributes.GRAYED_ATTRIBUTES) }
        toolTipText = node.tip?.let { "<html>" + StringUtil.escapeXmlEntities(it) + "</html>" }
    }
}

// A change of theme gives a text area its monospaced font back.
private class Note : JBTextArea() {
    override fun updateUI() {
        super.updateUI()
        font = UIUtil.getLabelFont()
        background = UIUtil.getPanelBackground()
    }
}

// One view of rtly: a tree of rows under a note.
internal class View(
    private val project: Project,
    val id: String,
) : JPanel(BorderLayout()) {
    val root = DefaultMutableTreeNode()
    private val model = DefaultTreeModel(root)
    private val tree = Tree(model)
    private val note = Note()
    val text: String
        get() = note.text

    init {
        note.isEditable = false
        note.lineWrap = true
        note.wrapStyleWord = true
        note.border = JBUI.Borders.empty(NOTE_GAP)
        tree.isRootVisible = false
        tree.showsRootHandles = true
        tree.cellRenderer = Cells()
        ToolTipManager.sharedInstance().registerComponent(tree)
        TreeUIHelper.getInstance().installTreeSpeedSearch(tree)
        add(note, BorderLayout.NORTH)
        add(JBScrollPane(tree), BorderLayout.CENTER)
        listen()
    }

    private fun listen() {
        tree.addTreeWillExpandListener(
            object : TreeWillExpandListener {
                override fun treeWillExpand(event: TreeExpansionEvent) {
                    (event.path.lastPathComponent as? Row)?.let { more(it) }
                }

                override fun treeWillCollapse(event: TreeExpansionEvent) = Unit
            },
        )
        tree.addMouseListener(
            object : MouseAdapter() {
                override fun mouseClicked(e: MouseEvent) {
                    if (e.clickCount == 2) {
                        selected()?.let { openAt(project, it) }
                    }
                }
            },
        )
        tree.addMouseListener(
            object : PopupHandler() {
                override fun invokePopup(
                    comp: Component,
                    x: Int,
                    y: Int,
                ) {
                    val group = DefaultActionGroup(actions(selected() ?: return))
                    ActionManager
                        .getInstance()
                        .createActionPopupMenu(NAME, group)
                        .component
                        .show(comp, x, y)
                }
            },
        )
    }

    private fun selected(): Node? = (tree.lastSelectedPathComponent as? Row)?.node

    private fun actions(node: Node): List<AnAction> {
        val open =
            node.open?.let {
                object : AnAction("Open File"), DumbAware {
                    override fun actionPerformed(e: AnActionEvent) = openAt(project, node)
                }
            }
        val acts =
            node.acts.orEmpty().map { offered ->
                object : AnAction(), DumbAware {
                    init {
                        templatePresentation.setText(offered.title, false)
                    }

                    override fun actionPerformed(e: AnActionEvent) = act(project, offered)
                }
            }
        return listOfNotNull(open) + acts
    }

    private fun more(row: Row) {
        if (!row.node.more || row.asked || !row.node.children.isNullOrEmpty()) {
            return
        }
        row.asked = true
        ask(row.node.id) { page ->
            row.removeAllChildren()
            page?.nodes.orEmpty().forEach { row.add(Row(it)) }
            model.nodeStructureChanged(row)
        }
    }

    private fun ask(
        node: String?,
        show: (Page?) -> Unit,
    ) {
        val ask = ViewAsk()
        ask.id = id
        ask.node = node
        val editor = FileEditorManager.getInstance(project).selectedTextEditor
        val file = editor?.let { FileDocumentManager.getInstance().getFile(it.document) }
        if (file != null && file.extension in sources) {
            ask.uri = uriOf(file)
            if (id == GOALS) {
                val caret = editor.caretModel.logicalPosition
                ask.position = Position(caret.line, caret.column)
            }
        }
        askView(project, ask).whenComplete { page, failure ->
            ApplicationManager.getApplication().invokeLater {
                if (!project.isDisposed) {
                    if (failure != null) {
                        note.text = failure.cause?.message ?: failure.message.orEmpty()
                    } else {
                        show(page)
                    }
                }
            }
        }
    }

    private fun blocked(): String? =
        when {
            !trusted(project) -> {
                "Trust this project to use Rattlery. Until then you get colours only."
            }

            candidates().isEmpty() -> {
                "rtly was not found. Get it at https://rattlery.dev/getting-started, " +
                    "or set its path under Settings, Tools, Rattlery."
            }

            else -> {
                null
            }
        }

    fun refresh() {
        val reason = blocked()
        if (reason != null) {
            fill(emptyList(), reason)
            return
        }
        ask(null) { page ->
            if (page == null) {
                fill(emptyList(), "rtly is not running.")
            } else {
                val said = listOfNotNull(page.markdown, page.asOf?.let { "As of $it" })
                fill(page.nodes.orEmpty(), said.joinToString("\n"))
            }
        }
    }

    private fun fill(
        nodes: List<Node>,
        text: String,
    ) {
        note.text = text.trim()
        note.isVisible = text.isNotEmpty()
        tree.emptyText.text = if (text.isEmpty()) "Nothing to show" else ""
        root.removeAllChildren()
        nodes.forEach { root.add(Row(it)) }
        model.reload()
        root
            .children()
            .toList()
            .filterIsInstance<Row>()
            .filter { it.childCount > 0 && !it.node.more }
            .forEach { tree.expandPath(TreePath(it.path)) }
    }
}

private fun uriOf(file: VirtualFile): String = file.toNioPath().toUri().toString()

// The views of one project, kept for refreshes the server asks for.
@Service(Service.Level.PROJECT)
internal class Panels : Disposable {
    val views = mutableListOf<View>()
    var pinned = false

    override fun dispose() = views.clear()
}

internal fun redraw(
    project: Project,
    id: String?,
) {
    ApplicationManager.getApplication().invokeLater {
        if (!project.isDisposed) {
            project
                .service<Panels>()
                .views
                .filter { id == null || it.id == id }
                .forEach { it.refresh() }
        }
    }
}

internal fun showView(
    project: Project,
    id: String,
) {
    val window = ToolWindowManager.getInstance(project).getToolWindow(NAME) ?: return
    window.activate {
        window.contentManager.contents.getOrNull(viewIds.indexOf(id))?.let {
            window.contentManager.setSelectedContent(it)
        }
        redraw(project, id)
    }
}

internal fun showGoals(project: Project) = showView(project, GOALS)

internal fun pinGoals(project: Project) {
    val panels = project.service<Panels>()
    panels.pinned = !panels.pinned
    redraw(project, GOALS)
}

// Goals are those at the caret, so they are asked again when it moves.
private fun follow(
    project: Project,
    parent: Disposable,
) {
    val alarm = Alarm(Alarm.ThreadToUse.SWING_THREAD, parent)
    EditorFactory.getInstance().eventMulticaster.addCaretListener(
        object : CaretListener {
            override fun caretPositionChanged(event: CaretEvent) {
                val file = FileDocumentManager.getInstance().getFile(event.editor.document)
                val ours = event.editor.project == project && file?.extension in sources
                if (ours && !project.service<Panels>().pinned) {
                    alarm.cancelAllRequests()
                    alarm.addRequest({ redraw(project, GOALS) }, CARET_MILLIS)
                }
            }
        },
        parent,
    )
}

class Views :
    ToolWindowFactory,
    DumbAware {
    override fun createToolWindowContent(
        project: Project,
        toolWindow: ToolWindow,
    ) {
        val panels = project.service<Panels>()
        viewIds.forEach { id ->
            val view = View(project, id)
            panels.views.add(view)
            val panel = SimpleToolWindowPanel(true)
            panel.setContent(view)
            val content =
                ContentFactory.getInstance().createContent(panel, id.replaceFirstChar { it.uppercase() }, false)
            content.isCloseable = false
            toolWindow.contentManager.addContent(content)
        }
        val alarmOwner = Disposer.newDisposable("rattlery.views")
        Disposer.register(toolWindow.disposable, alarmOwner)
        follow(project, alarmOwner)
        greet(project)
        redraw(project, null)
    }
}
