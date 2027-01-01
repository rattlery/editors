package dev.rattlery.jetbrains

import com.intellij.notification.Notification
import com.intellij.notification.Notifications
import javax.swing.tree.DefaultMutableTreeNode

class ViewsTest : StandinTestCase() {
    private fun labels(view: View): List<String> =
        view.root
            .children()
            .toList()
            .map { (it as DefaultMutableTreeNode).userObject.toString() }

    fun testThePackagesView() {
        open("lib.rt", SOURCE)
        val view = View(fixture.project, "packages")
        view.refresh()
        waitFor("the packages") { view.root.childCount > 0 }
        assertContainsElements(labels(view), "github.com/rattlery/hex")
        assertTrue(logged(), logged().contains("rattlery/view"))
    }

    fun testEveryViewFills() {
        open("lib.rt", SOURCE)
        listOf("contracts", "promises", "goals", "publish").forEach { id ->
            val view = View(fixture.project, id)
            view.refresh()
            waitFor("the $id view") { view.root.childCount > 0 || view.text.isNotEmpty() }
            assertFalse(id, view.text == "rtly is not running.")
        }
    }

    fun testFirstStartOffersRtly() {
        Settings.options().path = ""
        val shown = mutableListOf<Notification>()
        fixture.project.messageBus.connect(testRootDisposable).subscribe(
            Notifications.TOPIC,
            object : Notifications {
                override fun notify(notification: Notification) {
                    shown.add(notification)
                }
            },
        )
        greet(fixture.project)
        waitFor("the notice") { shown.any { "rtly was not found" in it.content } }
        val offered = shown.flatMap { it.actions }.map { it.templatePresentation.text }
        assertContainsElements(offered, "Install rtly", "How to get it")
    }

    fun testAViewSaysThatRtlyIsMissing() {
        Settings.options().path = standin.resolve("absent").toString()
        val view = View(fixture.project, "packages")
        view.refresh()
        assertTrue(view.text, view.text.contains("rtly was not found"))
        assertFalse(ran())
    }
}
