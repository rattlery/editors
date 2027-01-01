package dev.rattlery.jetbrains

import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant
import kotlin.jvm.optionals.getOrNull

private val WATCHED = Regex("rtly|bazel|rattle|antt")
private val OUTPUT_BASE = Regex("""--output_base=(\S+)""")
private const val LINE = 400
private const val LOG_LINES = 60

internal fun stuck(): String {
    val running =
        ProcessHandle
            .allProcesses()
            .toList()
            .filter { process -> WATCHED.containsMatchIn(commandOf(process)) }
            .map { process ->
                val info = process.info()
                val parent = process.parent().getOrNull()?.pid()
                val cpu = info.totalCpuDuration().getOrNull()
                val since = info.startInstant().getOrNull()
                "${process.pid()} under $parent, since $since, cpu $cpu: ${commandOf(process)}"
            }
    val logs =
        running
            .mapNotNull { OUTPUT_BASE.find(it)?.groupValues?.get(1) }
            .distinct()
            .map { Path.of(it, "command.log") }
            .filter(Files::isRegularFile)
            .map { log ->
                "$log:\n" +
                    Files
                        .readString(log)
                        .lines()
                        .takeLast(LOG_LINES)
                        .joinToString("\n")
            }
    val processes = running.map { it.take(LINE) }
    return (listOf("stuck at ${Instant.now()}") + processes + logs).joinToString("\n")
}

private fun commandOf(process: ProcessHandle) =
    process
        .info()
        .commandLine()
        .getOrNull()
        .orEmpty()
