package dev.rattlery.jetbrains

import com.intellij.execution.configurations.GeneralCommandLine
import com.intellij.execution.process.CapturingProcessHandler
import com.intellij.openapi.util.SystemInfo
import com.intellij.util.EnvironmentUtil
import java.io.File
import java.nio.file.Files
import java.nio.file.Path

private const val PROBE_MILLIS = 10_000

internal fun executable(): String = if (SystemInfo.isWindows) "rtly.exe" else "rtly"

private fun installed(): Path? =
    if (SystemInfo.isWindows) {
        EnvironmentUtil.getValue("LOCALAPPDATA")?.let { Path.of(it, "rtly", "bin", executable()) }
    } else {
        Path.of(System.getProperty("user.home"), ".local", "bin", executable())
    }

// Only looks at files, so it starts no process.
internal fun candidates(): List<Path> {
    val chosen = Settings.options().path.trim()
    if (chosen.isNotEmpty()) {
        return listOf(Path.of(chosen)).filter { Files.isRegularFile(it) }
    }
    val onPath =
        EnvironmentUtil
            .getValue("PATH")
            .orEmpty()
            .splitToSequence(File.pathSeparatorChar)
            .filter { it.isNotEmpty() }
            .map { Path.of(it, executable()) }
            .filter { it.isAbsolute }
            .toList()
    return (onPath + listOfNotNull(installed())).filter { Files.isRegularFile(it) }.distinct()
}

private fun answer(
    program: Path,
    vararg arguments: String,
): String? {
    val command =
        GeneralCommandLine(program.toString())
            .withParameters(*arguments)
            .withEnvironment(environment())
    val said = runCatching { CapturingProcessHandler(command).runProcess(PROBE_MILLIS) }.getOrNull()
    return said?.takeIf { !it.isTimeout && it.exitCode == 0 }?.stdout
}

// Starts processes, so never on the UI thread and never for an untrusted project.
internal fun serving(): Path? =
    candidates().firstOrNull {
        answer(it, "version")?.startsWith("rtly ") == true && answer(it, "help", "lsp") != null
    }
