package dev.rattlery.jetbrains

import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant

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
                val parent = process.parent().map { it.pid().toString() }.orElse("?")
                val cpu = info.totalCpuDuration().map { it.toString() }.orElse("?")
                val since = info.startInstant().map { it.toString() }.orElse("?")
                "${process.pid()} under $parent, since $since, cpu $cpu: ${commandOf(process)}"
            }
    val logs =
        running
            .asSequence()
            .mapNotNull { OUTPUT_BASE.find(it)?.run { groupValues[1] } }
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
        .orElse("")
