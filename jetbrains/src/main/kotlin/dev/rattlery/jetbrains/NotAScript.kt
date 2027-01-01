package dev.rattlery.jetbrains

import com.intellij.psi.PsiElement
import com.intellij.psi.PsiFile
import com.intellij.sh.run.ShRunnerAdditionalCondition

// The Shell Script plugin offers to run every file that starts with "#!", as Rattle's "#![dialect(Rust)]" does.
internal class NotAScript : ShRunnerAdditionalCondition {
    override fun isRunningProhibitedForElement(element: PsiElement): Boolean =
        isRunningProhibitedForFile(element.containingFile)

    override fun isRunningProhibitedForFile(file: PsiFile): Boolean = file.virtualFile?.extension in sources
}
