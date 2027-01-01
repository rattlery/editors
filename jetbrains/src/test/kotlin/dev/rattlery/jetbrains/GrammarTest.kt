package dev.rattlery.jetbrains

import com.intellij.openapi.actionSystem.IdeActions
import com.intellij.openapi.editor.ex.EditorEx

class GrammarTest : StandinTestCase() {
    override fun setUp() {
        super.setUp()
        Settings.options().path = standin.resolve("absent").toString()
    }

    fun testRattleAndAnttFilesAreColoured() {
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

    fun testCommentsBracketsAndFolding() {
        fixture.configureByText("a.rt", "fn a() <caret>")
        fixture.type("{")
        fixture.checkResult("fn a() {}")
        fixture.configureByText("b.rt", "<caret>fn b() {}\n")
        fixture.performEditorAction(IdeActions.ACTION_COMMENT_LINE)
        assertTrue(
            fixture.editor.document.text,
            fixture.editor.document.text
                .startsWith("//"),
        )
        fixture.configureByText("c.rt", "fn c() {\n    let x = 1;\n    x\n}\n")
        com.intellij.testFramework.EditorTestUtil
            .buildInitialFoldingsInBackground(fixture.editor)
        assertTrue(
            "no fold region",
            fixture.editor.foldingModel.allFoldRegions
                .isNotEmpty(),
        )
        assertFalse(ran())
    }
}
