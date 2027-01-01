package dev.rattlery.jetbrains

import com.intellij.openapi.editor.event.DocumentEvent
import com.intellij.openapi.editor.event.DocumentListener

class BraceProbeTest : StandinTestCase() {
    fun testWhoClosesTheBrace() {
        val seen = mutableListOf<String>()
        listOf("a.rt", "b.swift", "c.txt").forEach { name ->
            fixture.configureByText(name, "fn a() <caret>")
            val listener =
                object : DocumentListener {
                    override fun documentChanged(event: DocumentEvent) {
                        val by =
                            Throwable()
                                .stackTrace
                                .map { it.className }
                                .filter { "lsp4ij" in it || "textmate" in it || "Handler" in it || "rattlery" in it }
                        seen.add(name + " +" + event.newFragment + " at " + event.offset + " by " + by.distinct())
                    }
                }
            fixture.editor.document.addDocumentListener(listener, testRootDisposable)
            fixture.type("{")
            seen.add(name + " holds " + fixture.editor.document.text)
        }
        fail(seen.joinToString("\n"))
    }
}
