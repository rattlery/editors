package dev.rattlery.jetbrains

import com.intellij.lang.documentation.ide.IdeDocumentationTargetProvider
import com.intellij.platform.backend.documentation.DocumentationData
import com.intellij.testFramework.PlatformTestUtil
import com.intellij.testFramework.fixtures.CodeInsightTestFixture
import com.redhat.devtools.lsp4ij.features.documentation.LSPDocumentationTarget
import com.redhat.devtools.lsp4ij.features.documentation.LSPPendingHoverDocumentationTarget

// What the documentation popup of the IDE shows at this place.
internal fun hoverAt(
    fixture: CodeInsightTestFixture,
    offset: Int,
): String {
    val documentation = IdeDocumentationTargetProvider.getInstance(fixture.project)
    var shown = ""
    PlatformTestUtil.waitWithEventsDispatching(
        "no hover",
        {
            val targets = documentation.documentationTargets(fixture.editor, fixture.file, offset)
            shown =
                targets.joinToString("") { target ->
                    when (target) {
                        is LSPDocumentationTarget -> {
                            (target.computeDocumentation() as? DocumentationData)?.html.orEmpty()
                        }

                        is LSPPendingHoverDocumentationTarget -> {
                            target.html.orEmpty()
                        }

                        else -> {
                            ""
                        }
                    }
                }
            shown.isNotEmpty()
        },
        WAIT_SECONDS,
    )
    return shown
}
