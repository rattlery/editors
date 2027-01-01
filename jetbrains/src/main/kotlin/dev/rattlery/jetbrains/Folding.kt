package dev.rattlery.jetbrains

import com.intellij.lang.ASTNode
import com.intellij.lang.folding.FoldingBuilderEx
import com.intellij.lang.folding.FoldingDescriptor
import com.intellij.openapi.editor.Document
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.util.TextRange
import com.intellij.psi.PsiElement

// Comments and strings come first, so that their braces are passed over.
private val braceOrSkipped = Regex("""//[^\n]*|/\*[\s\S]*?\*/|"(?:\\.|[^"\\\n])*"|[{}]""")

private fun blocks(text: CharSequence): List<TextRange> {
    val open = ArrayDeque<Int>()
    val found = mutableListOf<TextRange>()
    braceOrSkipped.findAll(text).forEach { match ->
        if (match.value == "{") {
            open.addLast(match.range.first)
        } else if (match.value == "}") {
            open.removeLastOrNull()?.let { found.add(TextRange(it, match.range.last + 1)) }
        }
    }
    return found.filter { '\n' in text.subSequence(it.startOffset, it.endOffset) }
}

// A TextMate grammar cannot fold, so this folds braces while there is no rtly to do it.
class Folding :
    FoldingBuilderEx(),
    DumbAware {
    override fun buildFoldRegions(
        root: PsiElement,
        document: Document,
        quick: Boolean,
    ): Array<FoldingDescriptor> {
        val file = root.containingFile.originalFile.virtualFile
        if (file?.extension !in sources || usable(root.project)) {
            return FoldingDescriptor.EMPTY_ARRAY
        }
        return blocks(document.immutableCharSequence).map { FoldingDescriptor(root.node, it) }.toTypedArray()
    }

    override fun getPlaceholderText(node: ASTNode): String = "{...}"

    override fun isCollapsedByDefault(node: ASTNode): Boolean = false
}
