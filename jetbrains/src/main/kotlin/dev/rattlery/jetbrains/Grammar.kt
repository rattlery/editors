package dev.rattlery.jetbrains

import com.intellij.ide.plugins.cl.PluginAwareClassLoader
import com.intellij.openapi.extensions.PluginAware
import com.intellij.openapi.extensions.PluginDescriptor
import com.intellij.openapi.extensions.PluginId
import org.jetbrains.plugins.textmate.api.TextMateBundleProvider

internal val pluginId = PluginId.getId("dev.rattlery.jetbrains")

internal fun pluginOf(type: Class<*>): PluginDescriptor? =
    (type.classLoader as? PluginAwareClassLoader)?.pluginDescriptor

// The platform hands each extension its own plugin, and the lookups by id are internal API.
class Grammar :
    TextMateBundleProvider,
    PluginAware {
    private var plugin: PluginDescriptor? = null

    override fun setPluginDescriptor(pluginDescriptor: PluginDescriptor) {
        plugin = pluginDescriptor
    }

    override fun getBundles(): List<TextMateBundleProvider.PluginBundle> =
        listOf(TextMateBundleProvider.PluginBundle("rattle", checkNotNull(plugin).pluginPath.resolve("textmate")))
}
