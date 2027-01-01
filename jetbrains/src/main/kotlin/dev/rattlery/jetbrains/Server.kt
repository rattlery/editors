package dev.rattlery.jetbrains

import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.intellij.execution.configurations.GeneralCommandLine
import com.intellij.openapi.application.ApplicationInfo
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile
import com.redhat.devtools.lsp4ij.LanguageServerFactory
import com.redhat.devtools.lsp4ij.LanguageServerManager
import com.redhat.devtools.lsp4ij.ServerStatus
import com.redhat.devtools.lsp4ij.client.LanguageClientImpl
import com.redhat.devtools.lsp4ij.client.features.LSPClientFeatures
import com.redhat.devtools.lsp4ij.server.CannotStartProcessException
import com.redhat.devtools.lsp4ij.server.OSProcessStreamConnectionProvider
import com.redhat.devtools.lsp4ij.server.StreamConnectionProvider
import org.eclipse.lsp4j.ClientInfo
import org.eclipse.lsp4j.ExecuteCommandParams
import org.eclipse.lsp4j.InitializeParams
import org.eclipse.lsp4j.InitializeResult
import org.eclipse.lsp4j.Location
import org.eclipse.lsp4j.Position
import org.eclipse.lsp4j.WorkspaceFolder
import org.eclipse.lsp4j.jsonrpc.messages.Message
import org.eclipse.lsp4j.jsonrpc.messages.ResponseMessage
import org.eclipse.lsp4j.jsonrpc.services.JsonNotification
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest
import org.eclipse.lsp4j.services.LanguageServer
import java.nio.file.Path
import java.util.concurrent.CompletableFuture

internal const val SERVER_ID = "rtly"

class ViewAsk {
    var id = ""
    var uri: String? = null
    var node: String? = null
    var position: Position? = null
}

class Act {
    var title = ""
    var command = ""
    var ask: String? = null
    var args: JsonElement? = null
}

class Node {
    var id = ""
    var label = ""
    var detail: String? = null
    var icon: String? = null
    var tip: String? = null
    var open: Location? = null
    var acts: List<Act>? = null
    var children: List<Node>? = null
    var more = false
}

class Page {
    var title = ""
    var markdown: String? = null
    var asOf: String? = null
    var nodes: List<Node>? = null
}

class ViewChanged {
    var id: String? = null
}

interface RtlyServer : LanguageServer {
    @JsonRequest("rattlery/view")
    fun view(ask: ViewAsk): CompletableFuture<Page>
}

class ServerFactory : LanguageServerFactory {
    override fun createConnectionProvider(project: Project): StreamConnectionProvider = Connection(project)

    override fun createLanguageClient(project: Project): LanguageClientImpl = Client(project)

    override fun getServerInterface(): Class<out LanguageServer> = RtlyServer::class.java

    override fun createClientFeatures(): LSPClientFeatures = Features()
}

private class Connection(
    private val project: Project,
) : OSProcessStreamConnectionProvider() {
    override fun start() {
        val rtly =
            serving().takeIf { trusted(project) }
                ?: throw CannotStartProcessException("No rtly that serves editors, or the project is not trusted.")
        commandLine =
            GeneralCommandLine(rtly.toString(), "lsp")
                .withWorkingDirectory(project.basePath?.let { Path.of(it) })
                .withEnvironment(environment())
        super.start()
    }

    override fun getInitializationOptions(rootUri: VirtualFile?): Any = initializationOptions(project)

    // LSP4IJ drops the answer of a command the server lists. Unlisted, the plugin's action of that name runs it.
    override fun handleMessage(
        message: Message,
        languageServer: LanguageServer?,
        rootUri: VirtualFile?,
    ) {
        val said = (message as? ResponseMessage)?.result as? InitializeResult
        said?.capabilities?.executeCommandProvider?.commands = emptyList()
    }
}

private class Client(
    project: Project,
) : LanguageClientImpl(project) {
    @JsonNotification("rattlery/viewChanged")
    fun viewChanged(changed: ViewChanged) {
        redraw(project, changed.id)
    }

    override fun createSettings(): Any = JsonObject().apply { add("rattlery", serverSettings(project)) }

    override fun handleServerStatusChanged(serverStatus: ServerStatus) {
        super.handleServerStatusChanged(serverStatus)
        if (serverStatus == ServerStatus.started) {
            redraw(project, null)
        }
    }
}

private class Features : LSPClientFeatures() {
    override fun isEnabled(file: VirtualFile): Boolean = usable(project) && super.isEnabled(file)

    // rtly knows an editor by this name.
    override fun initializeParams(initializeParams: InitializeParams) {
        initializeParams.clientInfo = ClientInfo("JetBrains", ApplicationInfo.getInstance().fullVersion)
        // A project without a content root has no folder to send, and rtly looks for rtly.toml in it.
        if (initializeParams.workspaceFolders.isNullOrEmpty()) {
            project.basePath?.let { base ->
                val uri = Path.of(base).toUri().toString()
                initializeParams.workspaceFolders = listOf(WorkspaceFolder(uri.removeSuffix("/"), project.name))
            }
        }
    }
}

// Looks at files only, so it holds the promise that an untrusted project starts no process.
internal fun usable(project: Project): Boolean = trusted(project) && candidates().isNotEmpty()

internal fun restartServer(project: Project) {
    if (usable(project)) {
        LanguageServerManager
            .getInstance(project)
            .start(SERVER_ID, LanguageServerManager.StartOptions().setForceRestart(true))
    }
    redraw(project, null)
}

private fun <T> server(
    project: Project,
    request: (LanguageServer) -> CompletableFuture<T>,
): CompletableFuture<T?> =
    if (usable(project)) {
        LanguageServerManager
            .getInstance(project)
            .getLanguageServer(SERVER_ID)
            .thenCompose { item ->
                item?.server?.let { found -> request(found).thenApply<T?> { it } }
                    ?: CompletableFuture.completedFuture(null)
            }
    } else {
        CompletableFuture.completedFuture(null)
    }

internal fun askView(
    project: Project,
    ask: ViewAsk,
): CompletableFuture<Page?> = server(project) { (it as RtlyServer).view(ask) }

internal fun execute(
    project: Project,
    command: String,
    args: JsonObject,
): CompletableFuture<Any?> =
    server(project) { it.workspaceService.executeCommand(ExecuteCommandParams(command, listOf(args))) }
