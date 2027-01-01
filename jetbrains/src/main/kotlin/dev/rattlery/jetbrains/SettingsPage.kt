package dev.rattlery.jetbrains

import com.intellij.openapi.options.BoundConfigurable
import com.intellij.openapi.project.ProjectManager
import com.intellij.openapi.ui.DialogPanel
import com.intellij.ui.dsl.builder.AlignX
import com.intellij.ui.dsl.builder.COLUMNS_TINY
import com.intellij.ui.dsl.builder.Panel
import com.intellij.ui.dsl.builder.bindIntText
import com.intellij.ui.dsl.builder.bindItem
import com.intellij.ui.dsl.builder.bindSelected
import com.intellij.ui.dsl.builder.bindText
import com.intellij.ui.dsl.builder.columns
import com.intellij.ui.dsl.builder.panel
import com.intellij.ui.dsl.builder.toNullableProperty

// Wider comments push the page past the settings dialog at its first size.
private const val COMMENT_WIDTH = 36

class SettingsPage : BoundConfigurable("Rattlery") {
    private val options = Settings.options()

    override fun createPanel(): DialogPanel =
        panel {
            program()
            checking()
            packages()
        }

    override fun apply() {
        super.apply()
        ProjectManager.getInstance().openProjects.forEach { restartServer(it) }
    }

    private fun Panel.program() {
        row("rtly program:") {
            textField()
                .columns(COLUMNS_TINY)
                .resizableColumn()
                .bindText(options::path)
                .align(AlignX.FILL)
                .comment("Empty: the rtly on PATH, or where its installer puts it.", COMMENT_WIDTH)
        }
        row("Who reads and runs Rattle code:") {
            comboBox(listOf(AUTO, "on", "off"))
                .bindItem(options::codeSupport.toNullableProperty(AUTO))
                .comment(
                    "auto: leave it to another Rattle plugin when one is on. on: Rattlery. off: not Rattlery.",
                    COMMENT_WIDTH,
                )
        }
    }

    private fun Panel.checking() {
        row("Check proofs on:") {
            comboBox(listOf("save", "demand", "off")).bindItem(options::checkOn.toNullableProperty("save"))
        }
        row("Seconds until a check is stopped (0: no limit):") {
            intTextField(0..Int.MAX_VALUE).bindIntText(options::checkTimeout)
        }
        row("Threads of a check (0: rtly decides):") {
            intTextField(0..Int.MAX_VALUE).bindIntText(options::checkThreads)
        }
        row("Extra check arguments, one per line:") {
            textArea()
                .columns(COLUMNS_TINY)
                .resizableColumn()
                .bindText(options::checkArguments)
                .align(AlignX.FILL)
        }
        row { checkBox("Show parameter names and other hints").bindSelected(options::hints) }
        row { checkBox("Warn about weak contracts, unsafe code and open proofs").bindSelected(options::lint) }
    }

    private fun Panel.packages() {
        row { checkBox("Show pre-release versions of packages").bindSelected(options::prereleases) }
        row { checkBox("Offline: ask the registry nothing").bindSelected(options::offline) }
        row {
            checkBox("Let rtly tell the Rattlery registry that its requests come from a JetBrains IDE")
                .bindSelected({ options.naming == YES }, { options.naming = if (it) YES else NO })
        }
    }
}
