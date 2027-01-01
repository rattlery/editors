package dev.rattlery.screens

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.diagnostic.thisLogger
import com.intellij.openapi.project.Project
import com.intellij.openapi.startup.ProjectActivity
import java.nio.file.Files
import java.nio.file.Path

private const val START_MILLIS = 30_000L

// Runs one tour of the IDE when the runner asks for one, then closes the IDE.
class Screens : ProjectActivity {
    override suspend fun execute(project: Project) {
        val folder = System.getenv("RATTLERY_SHOTS") ?: return
        ApplicationManager.getApplication().executeOnPooledThread {
            val tour = Tour(project, Path.of(folder).also { Files.createDirectories(it) })
            val done =
                runCatching {
                    pause(START_MILLIS)
                    if (System.getenv("RATTLERY_TOUR") == "first") tour.firstStart() else tour.everything()
                }
            done.exceptionOrNull()?.let { failure ->
                thisLogger().warn(failure)
                Files.writeString(Path.of(folder, "failed.txt"), failure.stackTraceToString())
            }
            ApplicationManager.getApplication().exit(true, true, false)
        }
    }
}
