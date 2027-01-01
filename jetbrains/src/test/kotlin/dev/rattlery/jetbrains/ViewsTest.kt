package dev.rattlery.jetbrains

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
        assertContainsElements(labels(view), "github.com/rattlery/hex", "github.com/rattlery/json")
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

    fun testAViewSaysThatRtlyIsMissing() {
        Settings.options().path = standin.resolve("absent").toString()
        val view = View(fixture.project, "packages")
        view.refresh()
        assertTrue(view.text, view.text.contains("rtly was not found"))
        assertFalse(ran())
    }
}
