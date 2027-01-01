package dev.rattlery.screens

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import java.awt.Component
import java.awt.Container
import java.awt.Point
import java.awt.Rectangle
import java.awt.Robot
import java.awt.Toolkit
import java.awt.Window
import java.awt.event.InputEvent
import java.nio.file.Path
import javax.imageio.ImageIO
import javax.swing.AbstractButton
import javax.swing.JLabel
import javax.swing.SwingUtilities

private const val SETTLE_MILLIS = 2_000L

// Looking must work while a dialog is open. Changing the model is only allowed with the state of no dialog.
internal fun <T> onScreen(
    state: ModalityState = ModalityState.any(),
    work: () -> T,
): T {
    var result: Result<T>? = null
    ApplicationManager.getApplication().invokeAndWait({ result = runCatching(work) }, state)
    return checkNotNull(result).getOrThrow()
}

internal fun pause(millis: Long = SETTLE_MILLIS) = Thread.sleep(millis)

// The display of the runner: what a person would see, and a mouse on it.
internal class Display(
    private val folder: Path,
) {
    private val robot = Robot()

    fun shot(name: String) {
        pause()
        val size = Rectangle(Toolkit.getDefaultToolkit().screenSize)
        ImageIO.write(robot.createScreenCapture(size), "png", folder.resolve("$name.png").toFile())
    }

    fun move(point: Point) {
        robot.mouseMove(point.x, point.y)
    }

    fun click(point: Point) {
        move(point)
        robot.mousePress(InputEvent.BUTTON1_DOWN_MASK)
        robot.mouseRelease(InputEvent.BUTTON1_DOWN_MASK)
    }
}

private fun within(root: Component): Sequence<Component> =
    sequence {
        yield(root)
        (root as? Container)?.components?.forEach { yieldAll(within(it)) }
    }

private fun textOf(component: Component): String? =
    when (component) {
        is AbstractButton -> component.text
        is JLabel -> component.text
        else -> null
    }

private fun middle(found: Component): Point {
    val point = Point(found.width / 2, found.height / 2)
    SwingUtilities.convertPointToScreen(point, found)
    return point
}

// The middle of the link or button with this text, wherever a window shows it.
internal fun placeOf(text: String): Point? =
    onScreen {
        Window
            .getWindows()
            .asSequence()
            .filter { it.isShowing }
            .flatMap { within(it) }
            .firstOrNull { it.isShowing && textOf(it) == text }
            ?.let { middle(it) }
    }
