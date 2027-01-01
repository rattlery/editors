package dev.rattlery.jetbrains

import com.intellij.openapi.actionSystem.IdeActions
import com.intellij.openapi.editor.ex.EditorEx
import com.intellij.testFramework.EditorTestUtil

class GrammarTest : StandinTestCase() {
    override fun setUp() {
        super.setUp()
        Settings.options().path = standin.resolve("absent").toString()
    }

    fun testFilesAreColoured() {
        listOf("a.rt" to "pub fn zero() -> u32 { 0 } // end\n", "b.antt" to "-- note\ntheorem t : True := trivial\n")
            .forEach { (name, text) ->
                fixture.configureByText(name, text)
                assertEquals(name, "textmate", fixture.file.virtualFile.fileType.name)
                val tokens = (fixture.editor as EditorEx).highlighter.createIterator(0)
                val kinds = mutableSetOf<String>()
                while (!tokens.atEnd()) {
                    kinds.add(tokens.tokenType.toString())
                    tokens.advance()
                }
                assertTrue("$name: $kinds", kinds.size > 2)
            }
    }

    fun testNoScriptRunOnLineOne() {
        val offered =
            listOf("a.rt", "b.txt").map { name ->
                fixture.configureByText(name, "#![dialect(Rust)]\n")
                fixture.doHighlighting()
                fixture.findAllGutters().size
            }
        assertEquals(offered.toString(), 0, offered[0])
        assertTrue("the control has no run mark: $offered", offered[1] > 0)
    }

    fun testOneCloserAtTheEndOfAFile() {
        listOf("{" to "{}", "{}" to "{}", "(" to "()", "[" to "[]").forEach { (typed, held) ->
            fixture.configureByText("a.rt", "fn a() <caret>")
            fixture.type(typed)
            assertEquals(typed, "fn a() $held", fixture.editor.document.text)
        }
    }

    fun testRattleFilesCarryOurIcon() {
        val drawn =
            listOf("c.rt", "d.antt", "e.txt").map { name ->
                Icons().getIcon(fixture.addFileToProject(name, "").virtualFile, 0, fixture.project) != null
            }
        assertEquals(listOf(true, true, false), drawn)
    }

    fun testCommentsBracketsAndFolding() {
        fixture.configureByText("b.rt", "<caret>fn b() {}\n")
        fixture.performEditorAction(IdeActions.ACTION_COMMENT_LINE)
        assertTrue(
            fixture.editor.document.text,
            fixture.editor.document.text
                .startsWith("//"),
        )
        fixture.configureByText("c.rt", listOf("fn c() {", "    let x = 1;", "    x", "}").joinToString("\n"))
        EditorTestUtil.buildInitialFoldingsInBackground(fixture.editor)
        assertTrue(
            "no fold region",
            fixture.editor.foldingModel.allFoldRegions
                .isNotEmpty(),
        )
        assertFalse(ran())
    }
}
