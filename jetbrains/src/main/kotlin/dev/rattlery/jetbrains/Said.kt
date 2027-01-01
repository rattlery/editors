package dev.rattlery.jetbrains

import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonPrimitive
import com.intellij.openapi.util.text.StringUtil

// The text of a failure. That of a refused request arrives escaped, and these places show plain text or escape it.
internal fun said(failure: Throwable): String =
    StringUtil.unescapeXmlEntities(failure.cause?.message ?: failure.message.orEmpty())

private fun list(
    reply: JsonObject,
    name: String,
): List<JsonElement> =
    reply
        .get(name)
        ?.takeIf { it.isJsonArray }
        ?.asJsonArray
        ?.toList()
        .orEmpty()

private fun strings(
    reply: JsonObject,
    name: String,
): List<String> = list(reply, name).map { it.text("name") ?: it.toString().trim('"') }

private fun packages(count: Int): String = if (count == 1) "1 package" else "$count packages"

private fun changes(reply: JsonObject): String {
    val named =
        listOf("added" to "Added", "removed" to "Removed", "updated" to "Updated").mapNotNull { (key, word) ->
            val found = strings(reply, key)
            if (found.isEmpty()) null else "$word " + found.joinToString()
        }
    return (named + strings(reply, "lines") + strings(reply, "warnings")).joinToString("\n")
}

private fun audited(reply: JsonObject): String {
    val checked = reply.text("checked")?.toInt() ?: 0
    val found =
        list(reply, "findings").map { finding ->
            val problems = (finding as? JsonObject)?.let { strings(it, "problems") }.orEmpty()
            "${finding.text("name").orEmpty()} ${finding.text("version").orEmpty()}: ${problems.joinToString()}"
        }
    val head =
        when {
            checked == 0 -> "No packages to audit."
            found.isEmpty() -> "No problems found in ${packages(checked)}."
            else -> "Problems in ${found.size} of ${packages(checked)}:"
        }
    return (listOf(head) + found + strings(reply, "notes")).joinToString("\n")
}

private fun counted(
    reply: JsonObject,
    name: String,
    word: String,
    none: String,
): String {
    val count = reply.text(name)?.toInt() ?: 0
    return if (count == 0) none else "$word ${packages(count)}."
}

private fun unchanged(
    command: String,
    reply: JsonObject,
): String? =
    when (command) {
        "add" -> {
            "Nothing to add."
        }

        "remove" -> {
            "Taken out of rtly.toml. It stays in rtly.lock for now."
        }

        "update" -> {
            val held = list(reply, "held_back").size
            if (held == 0) "Everything is up to date." else "Nothing updated, ${packages(held)} held back."
        }

        else -> {
            null
        }
    }

// The protocol library reads every number as a fraction, and the counts of rtly are whole.
internal fun whole(read: JsonElement): JsonElement =
    when {
        read is JsonObject -> {
            JsonObject().also { made -> read.entrySet().forEach { made.add(it.key, whole(it.value)) } }
        }

        read is JsonArray -> {
            JsonArray().also { made -> read.forEach { made.add(whole(it)) } }
        }

        read is JsonPrimitive && read.isNumber && read.asDouble % 1 == 0.0 -> {
            JsonPrimitive(read.asLong)
        }

        else -> {
            read
        }
    }

// What to tell of the answer to a command, or null where the answer shows by itself.
internal fun said(
    command: String,
    reply: JsonObject,
): String? {
    val name = command.removePrefix("rattlery.server.")
    return when (name) {
        "audit" -> {
            audited(reply)
        }

        "verify" -> {
            counted(reply, "verified", "Verified", "No packages to verify.")
        }

        "fetch" -> {
            counted(reply, "fetched", "Fetched", "Nothing new to fetch.")
        }

        "cacheClean" -> {
            "Cleared the cache: ${reply.text("files") ?: "0"} files, ${reply.text("bytes") ?: "0"} bytes."
        }

        "newProject", "sbom" -> {
            reply.text("file")?.let { "Made $it" }
        }

        else -> {
            changes(reply).ifBlank { unchanged(name, reply) }
        }
    }
}

internal fun checks(reply: JsonObject): String =
    list(reply, "checks").joinToString("\n") {
        "${it.text("status").orEmpty().uppercase()}  ${it.text("name").orEmpty()}  ${it.text("text").orEmpty()}"
    }
