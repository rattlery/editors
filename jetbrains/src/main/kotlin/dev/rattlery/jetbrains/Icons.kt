package dev.rattlery.jetbrains

import com.intellij.ide.FileIconProvider
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.IconLoader
import com.intellij.openapi.vfs.VirtualFile
import javax.swing.Icon

internal class Icons :
    FileIconProvider,
    DumbAware {
    override fun getIcon(
        file: VirtualFile,
        flags: Int,
        project: Project?,
    ): Icon? = icon.takeIf { !file.isDirectory && file.extension in sources && owners().isEmpty() }
}

private val icon = IconLoader.getIcon("/icons/rattle.svg", Icons::class.java)
