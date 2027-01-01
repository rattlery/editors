package dev.rattlery.jetbrains

import com.intellij.openapi.actionSystem.ActionManager

class RunTest : StandinTestCase() {
    fun testCommandLines() {
        assertEquals(listOf("run", "--bin", "main"), arguments("run", "//:main"))
        assertEquals(listOf("test", "--", "//:hex_test"), arguments("test", "//:hex_test"))
        assertEquals(listOf("build"), arguments("build", ""))
    }

    fun testPlacesInTheOutputAreLinks() {
        val folder = write("lib.rt", SOURCE).parent.toNioPath()
        val line = "  --> lib.rt:2:5\n"
        val found = checkNotNull(Places(fixture.project, folder).applyFilter(line, line.length))
        val link = found.resultItems.single()
        assertEquals("lib.rt:2:5", line.substring(link.highlightStartOffset, link.highlightEndOffset))
        assertNull(Places(fixture.project, folder).applyFilter("no place here\n", 14))
    }

    fun testLensCommandsExist() {
        listOf("rattlery.run", "rattlery.copyGoal", "rattlery.openPage", "rattlery.server.comparePromises").forEach {
            assertTrue(it, ActionManager.getInstance().getAction(it) is LensAction)
        }
    }
}
