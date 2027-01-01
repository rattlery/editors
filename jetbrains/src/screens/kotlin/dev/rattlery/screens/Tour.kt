package dev.rattlery.screens

import com.intellij.ide.impl.ProjectUtil
import com.intellij.ide.ui.LafManager
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.OpenFileDescriptor
import com.intellij.openapi.options.ShowSettingsUtil
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.wm.ToolWindowManager
import com.intellij.openapi.wm.WindowManager
import java.awt.Point
import java.awt.Window
import java.nio.file.Files
import java.nio.file.Path
import javax.swing.JDialog

private const val SEED = "src/lib.rt"

private const val ANSWER_MILLIS = 60_000L

private const val HOVER_MILLIS = 5_000L

private const val TAB_MILLIS = 8_000L

private const val TRIES = 90

private const val HOVER_AWAY = 80

// What a person sees of the plugin, one picture each.
internal class Tour(
    private val project: Project,
    private val folder: Path,
) {
    private val display = Display(folder)

    private fun fill() =
        onScreen {
            val frame = checkNotNull(WindowManager.getInstance().getFrame(project))
            frame.setBounds(0, 0, frame.toolkit.screenSize.width, frame.toolkit.screenSize.height)
            ProjectUtil.focusProjectWindow(project, true)
        }

    private fun open(name: String): Editor =
        onScreen(ModalityState.nonModal()) {
            val path = Path.of(checkNotNull(project.basePath), name)
            val file = checkNotNull(LocalFileSystem.getInstance().refreshAndFindFileByNioFile(path))
            checkNotNull(FileEditorManager.getInstance(project).openTextEditor(OpenFileDescriptor(project, file), true))
        }

    private fun waitFor(
        what: String,
        done: () -> Boolean,
    ) {
        repeat(TRIES) {
            if (done()) {
                return
            }
            pause()
        }
        display.shot("missing-${what.replace(' ', '-')}")
        error("no $what")
    }

    // The first start on a machine with no rtly: the notice, and one click on its button.
    fun firstStart() {
        fill()
        open(SEED)
        waitFor("the notice") { placeOf("Install rtly") != null }
        display.shot("first-start-notice")
        display.click(checkNotNull(placeOf("Install rtly")))
        val installed = Path.of(System.getProperty("user.home"), ".local", "bin", "rtly")
        waitFor("rtly after the click") { Files.isExecutable(installed) }
        pause(HOVER_MILLIS)
        display.shot("first-start-installed")
    }

    private fun hover(
        editor: Editor,
        word: String,
        name: String,
    ) {
        val point =
            onScreen {
                val offset = editor.document.text.lastIndexOf(word) + 2
                val inside = editor.offsetToXY(offset)
                val corner = editor.contentComponent.locationOnScreen
                Point(corner.x + inside.x, corner.y + inside.y + editor.lineHeight / 2)
            }
        display.move(Point(point.x, point.y + HOVER_AWAY))
        pause()
        display.move(point)
        pause(HOVER_MILLIS)
        display.shot(name)
        display.move(Point(1, 1))
    }

    private fun tabs(theme: String) {
        val window = onScreen { checkNotNull(ToolWindowManager.getInstance(project).getToolWindow("Rattlery")) }
        onScreen { window.activate(null) }
        pause()
        onScreen { window.contentManager.contents.toList() }.forEach { content ->
            onScreen { window.contentManager.setSelectedContent(content, true) }
            pause(TAB_MILLIS)
            display.shot("view-${content.displayName.lowercase()}-$theme")
        }
        onScreen { window.hide() }
    }

    private fun settings(theme: String) {
        ApplicationManager.getApplication().invokeLater {
            ShowSettingsUtil.getInstance().showSettingsDialog(project, "Rattlery")
        }
        pause(TAB_MILLIS)
        display.shot("settings-$theme")
        onScreen {
            Window
                .getWindows()
                .filterIsInstance<JDialog>()
                .filter { it.isShowing }
                .forEach { DialogWrapper.findInstance(it.contentPane)?.close(DialogWrapper.CANCEL_EXIT_CODE) }
        }
        pause()
    }

    private fun look(theme: String) {
        onScreen {
            val themes = LafManager.getInstance()
            val wanted = themes.installedThemes.first { it.name.endsWith(theme) }
            themes.setCurrentLookAndFeel(wanted, false)
            themes.updateUI()
        }
        pause()
    }

    private fun themed(theme: String) {
        val suffix = theme.lowercase()
        look(theme)
        val editor = open(SEED)
        pause()
        display.shot("code-$suffix")
        hover(editor, "join_nibbles", "hover-$suffix")
        tabs(suffix)
        settings(suffix)
    }

    fun everything() {
        fill()
        open(SEED)
        pause(ANSWER_MILLIS)
        display.shot("consent-notice")
        placeOf("No")?.let { display.click(it) }
        themed("Light")
        themed("Dark")
        braces(project, folder, ::open)
    }
}
