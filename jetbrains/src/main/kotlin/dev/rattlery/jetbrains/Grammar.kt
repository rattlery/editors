package dev.rattlery.jetbrains

import com.intellij.ide.plugins.PluginManager
import com.intellij.openapi.extensions.PluginDescriptor
import com.intellij.openapi.extensions.PluginId
import org.jetbrains.plugins.textmate.api.TextMateBundleProvider

internal val pluginId = PluginId.getId("dev.rattlery.jetbrains")

internal fun ourPlugin(): PluginDescriptor = checkNotNull(PluginManager.getInstance().findEnabledPlugin(pluginId))

class Grammar : TextMateBundleProvider {
    override fun getBundles(): List<TextMateBundleProvider.PluginBundle> =
        listOf(TextMateBundleProvider.PluginBundle("rattle", ourPlugin().pluginPath.resolve("textmate")))
}
