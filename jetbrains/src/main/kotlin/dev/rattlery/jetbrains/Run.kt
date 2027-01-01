package dev.rattlery.jetbrains

import com.intellij.execution.RunContentExecutor
import com.intellij.execution.configurations.GeneralCommandLine
import com.intellij.execution.filters.Filter
import com.intellij.execution.filters.OpenFileHyperlinkInfo
import com.intellij.execution.process.KillableColoredProcessHandler
import com.intellij.execution.process.ProcessEvent
import com.intellij.execution.process.ProcessListener
import com.intellij.execution.process.ProcessTerminatedListener
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.SystemInfo
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.util.system.CpuArch
import java.nio.file.Path

private val place = Regex("""((?:[A-Za-z]:)?[^\s:()\[\]'"<>]+\.(?:rt|rti|antt|toml)):(\d+):(\d+)""")

// Makes file:line:column in the output of rtly clickable. A relative file is under the folder the command ran in.
internal class Places(
    private val project: Project,
    private val folder: Path,
) : Filter {
    override fun applyFilter(
        line: String,
        entireLength: Int,
    ): Filter.Result? {
        val found = place.find(line)
        val target = found?.let { LocalFileSystem.getInstance().findFileByNioFile(folder.resolve(it.groupValues[1])) }
        return target?.let { file ->
            val (_, row, column) = found.destructured
            val start = entireLength - line.length + found.range.first
            val link = OpenFileHyperlinkInfo(project, file, row.toInt() - 1, column.toInt() - 1)
            Filter.Result(start, start + found.value.length, link)
        }
    }
}

internal fun arguments(
    job: String,
    target: String,
): List<String> =
    when {
        target.isEmpty() -> listOf(job)
        job == "test" -> listOf(job, "--", target)
        else -> listOf(job, "--bin", target.substringAfterLast(':'))
    }

private fun console(
    project: Project,
    title: String,
    folder: Path,
    command: GeneralCommandLine,
    done: (Int) -> Unit = {},
) {
    ApplicationManager.getApplication().executeOnPooledThread {
        val handler = KillableColoredProcessHandler(command)
        ProcessTerminatedListener.attach(handler)
        handler.addProcessListener(
            object : ProcessListener {
                override fun processTerminated(event: ProcessEvent) = done(event.exitCode)
            },
        )
        ApplicationManager.getApplication().invokeLater {
            RunContentExecutor(project, handler)
                .withTitle(title)
                .withFilter(Places(project, folder))
                .run()
        }
    }
}

// Rattle's compiler runs on x86-64 Linux only.
private fun canProve(): Boolean = SystemInfo.isLinux && CpuArch.CURRENT == CpuArch.X86_64

internal fun run(
    project: Project,
    job: String,
    target: String,
    folder: Path,
) {
    if (!trusted(project)) {
        return
    }
    if (!canProve()) {
        notification(
            "Proofs run on x86-64 Linux only. Open the project on such a machine with remote development, " +
                "or let your CI prove it with \"rtly init --ci\".",
        ).notify(project)
        return
    }
    ApplicationManager.getApplication().executeOnPooledThread {
        serving()?.let { rtly ->
            val command =
                GeneralCommandLine(rtly.toString())
                    .withParameters(arguments(job, target))
                    .withWorkingDirectory(folder)
                    .withEnvironment(environment())
            console(project, "rtly $job $target".trim(), folder, command)
        }
    }
}

internal fun install(project: Project) {
    if (!trusted(project)) {
        return
    }
    val command =
        if (SystemInfo.isWindows) {
            GeneralCommandLine("powershell", "-NoProfile", "-Command", "irm https://rattlery.dev/install.ps1 | iex")
        } else {
            GeneralCommandLine("sh", "-c", "curl -fsSL https://rattlery.dev/install.sh | sh")
        }
    console(project, "Install rtly", Path.of(System.getProperty("user.home")), command) { code ->
        if (code == 0) {
            restartServer(project)
        }
    }
}
