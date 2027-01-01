package dev.rattlery.jetbrains

import com.intellij.notification.Notification
import com.intellij.notification.Notifications
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.util.io.FileUtil
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.testFramework.PlatformTestUtil
import com.intellij.testFramework.UsefulTestCase
import com.intellij.testFramework.fixtures.CodeInsightTestFixture
import com.intellij.testFramework.fixtures.IdeaTestFixtureFactory
import com.redhat.devtools.lsp4ij.LanguageServerManager
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.CompletableFuture
import kotlin.io.path.copyTo
import kotlin.io.path.createDirectories
import kotlin.io.path.exists
import kotlin.io.path.listDirectoryEntries
import kotlin.io.path.readText
import kotlin.io.path.writeText

internal const val WAIT_SECONDS = 60

internal const val SOURCE = """pub fn zero() -> u32
    ensures result == 0
{
    0
}
fn zero_twice() {}
"""

private const val OFFERED =
    "add remove update audit fetch verify conditions comparePromises doctor dryRun ciPreview ciWrite"

// A project on disk and the stand-in rtly of the editor tests as the rtly program.
// JUnit runs an open class too, and fails one with no test in it.
@Suppress("AbstractClassCanBeConcreteClass")
abstract class StandinTestCase : UsefulTestCase() {
    protected lateinit var fixture: CodeInsightTestFixture
    protected lateinit var standin: Path
    private val savedTrust = trustCheck

    override fun setUp() {
        super.setUp()
        val factory = IdeaTestFixtureFactory.getFixtureFactory()
        val light = factory.createFixtureBuilder(getTestName(false), true).fixture
        fixture = factory.createCodeInsightFixture(light)
        fixture.setUp()
        standin = install()
        Settings.options().path = standin.resolve(executable()).toString()
        Settings.options().naming = UNASKED
    }

    override fun tearDown() {
        try {
            trustCheck = savedTrust
            LanguageServerManager
                .getInstance(fixture.project)
                .stop(SERVER_ID, LanguageServerManager.StopOptions().setWillDisable(false))
            Settings.options().path = ""
            Settings.options().naming = UNASKED
            fixture.tearDown()
        } finally {
            super.tearDown()
        }
    }

    private fun install(): Path {
        val made = Files.createTempDirectory("standin")
        val tests = Path.of(System.getProperty("rattlery.tests"))
        val own = Path.of(checkNotNull(javaClass.getResource("/lsp")).toURI())
        listOf(tests.resolve("standin/recorded"), tests.resolve("standin/data"), own).forEach { folder ->
            folder.listDirectoryEntries().forEach { it.copyTo(made.resolve(it.fileName.toString()), true) }
        }
        val program = made.resolve(executable())
        Path.of(System.getProperty("rattlery.standin"), executable()).copyTo(program, true)
        assertTrue(program.toFile().setExecutable(true))
        val log = FileUtil.toSystemIndependentName(made.resolve("log").toString())
        val commands = OFFERED.split(" ").joinToString { "\"$it\"" }
        made.resolve("standin.json").writeText("""{"version": "0.24.0", "log": "$log", "commands": [$commands]}""")
        return made
    }

    protected fun logged(): String =
        standin
            .resolve("log")
            .takeIf { it.exists() }
            ?.readText()
            .orEmpty()

    protected fun notices(): List<Notification> {
        val shown = mutableListOf<Notification>()
        fixture.project.messageBus.connect(testRootDisposable).subscribe(
            Notifications.TOPIC,
            object : Notifications {
                override fun notify(notification: Notification) {
                    shown.add(notification)
                }
            },
        )
        return shown
    }

    protected fun ran(): Boolean = standin.resolve("runs").exists()

    protected fun write(
        name: String,
        text: String,
    ): VirtualFile {
        val path = Path.of(checkNotNull(fixture.project.basePath), name)
        path.parent.createDirectories()
        path.writeText(text)
        return checkNotNull(LocalFileSystem.getInstance().refreshAndFindFileByNioFile(path))
    }

    // Opens a file of a project with a manifest and waits until its server answers.
    protected fun open(
        name: String,
        text: String,
    ): VirtualFile {
        write("rtly.toml", """dependencies = ["github.com/rattlery/hex@^0.3.4"]""")
        val file = write(name, text)
        fixture.openFileInEditor(file)
        await(LanguageServerManager.getInstance(fixture.project).getLanguageServer(SERVER_ID))
        waitFor("rtly to hear of $name") { logged().contains(name) }
        return file
    }

    protected fun <T> await(future: CompletableFuture<T>): T {
        PlatformTestUtil.waitWithEventsDispatching("no answer", future::isDone, WAIT_SECONDS)
        return future.get()
    }

    protected fun waitFor(
        what: String,
        done: () -> Boolean,
    ) {
        PlatformTestUtil.waitWithEventsDispatching("waiting for $what", done, WAIT_SECONDS)
    }

    protected fun <T> background(work: () -> T): T =
        await(CompletableFuture.supplyAsync(work) { ApplicationManager.getApplication().executeOnPooledThread(it) })
}
