// Command standin is a stand-in rtly for the editor tests.
package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

type config struct {
	Version  string   `json:"version"`
	Log      string   `json:"log"`
	Commands []string `json:"commands"`
	Exit     int      `json:"exit"`
	NoLSP    bool     `json:"noLsp"`
	Hold     bool     `json:"hold"`
}

type message struct {
	Result  any             `json:"result,omitempty"`
	JSONRPC string          `json:"jsonrpc"`
	Method  string          `json:"method,omitempty"`
	ID      json.RawMessage `json:"id,omitempty"`
	Params  json.RawMessage `json:"params,omitempty"`
}

const (
	usage        = 2
	private      = 0o600
	checked      = 3
	nameKey      = "name"
	hexName      = "github.com/rattlery/hex"
	latest       = "1.2.0"
	versionKey   = "version"
	runTests     = "rattlery/runTests"
	codeField    = "code"
	messageField = "message"
	cancelled    = -32800

	versionField = "jsonrpc"
	methodField  = "method"
	executing    = "workspace/executeCommand"
	paramsField  = "params"
	rpcVersion   = "2.0"
	listed       = `{"packages":[{"name":"github.com/rattlery/hex","version":"0.1.0","kind":"direct"},` +
		`{"name":"github.com/rattlery/json","version":"0.2.0","kind":"transitive"}]}`
)

func main() {
	os.Exit(run(os.Args[1:], os.Stdin, os.Stdout, load()))
}

// Views, tests, answers and their events are JSON files next to the program, so a test can replace
// them. ${root} in one stands for the open folder.
func data(name, root string) (any, bool) {
	self, err := os.Executable()
	if err != nil {
		return nil, false
	}

	raw, err := os.ReadFile(filepath.Join(filepath.Dir(self), filepath.Base(name)))
	if err != nil {
		return nil, false
	}

	var parsed any

	err = json.Unmarshal([]byte(strings.ReplaceAll(string(raw), "${root}", root)), &parsed)
	if err != nil {
		panic(err)
	}

	return parsed, true
}

func view(params json.RawMessage, root string) (any, bool) {
	var ask struct {
		ID   string `json:"id"`
		Node string `json:"node"`
		URI  string `json:"uri"`
	}

	err := json.Unmarshal(params, &ask)
	if err != nil {
		return nil, false
	}

	// The record's buttons send back the uri that was asked about.
	if ask.ID == "record" {
		quoted, err := json.Marshal(ask.URI)
		if err != nil {
			return nil, false
		}

		root = strings.Trim(string(quoted), `"`)
	}

	if ask.Node != "" {
		// A Windows file name cannot hold the colon of a row id.
		node := strings.ReplaceAll(ask.Node, ":", "-")
		if found, has := data("view."+ask.ID+"."+node+".json", root); has || ask.ID != "page" {
			return found, has
		}
	}

	if !manifest(root) {
		if found, has := data("view."+ask.ID+".bare.json", root); has {
			return found, true
		}
	}

	return data("view."+ask.ID+".json", root)
}

func manifest(root string) bool {
	folder, err := url.Parse(root)
	if err != nil {
		return false
	}

	dir := folder.Path
	if len(dir) > 2 && dir[2] == ':' {
		dir = dir[1:]
	}

	_, err = os.Stat(filepath.Join(filepath.FromSlash(dir), "rtly.toml"))

	return err == nil
}

func load() config {
	conf := config{
		Version: "0.19.0",
		NoLSP:   false,
		Hold:    false,
		Log:     "",
		Exit:    0,
		Commands: []string{
			"search", "searchContracts", "add", "remove", "update", "audit", "fetch", "verify",
			"newProject", "toolchainInstall", "toolchainPin", "doctor", "sbom", "vendor",
			"cacheClean", "login", "loginOpen", "logout", "dryRun", "ciPreview", "ciWrite",
			"check", "stopCheck", "acceptState", "protectFile", "unprotectFile",
			"plantMistakes", "proofReport",
		},
	}

	self, err := os.Executable()
	if err != nil {
		return conf
	}

	raw, err := os.ReadFile(filepath.Join(filepath.Dir(self), "standin.json"))
	if err == nil {
		err = json.Unmarshal(raw, &conf)
		if err != nil {
			panic(err)
		}
	}

	return conf
}

func ran(args []string) {
	self, err := os.Executable()
	if err != nil {
		panic(err)
	}

	log := config{
		Log:      filepath.Join(filepath.Dir(self), "runs"),
		Version:  "",
		Commands: nil,
		Exit:     0,
		NoLSP:    false,
		Hold:     false,
	}
	record(log, strings.Join(args, " "), nil)
}

func run(args []string, input io.Reader, out io.Writer, conf config) int {
	ran(args)

	switch strings.Join(args, " ") {
	case versionKey:
		say(out, "rtly "+conf.Version+"\n")
	case "help lsp":
		if conf.NoLSP {
			return usage
		}
	case "list --json":
		record(conf, "list", nil)
		say(out, list())
	case "lsp":
		record(conf, "started", json.RawMessage(strconv.Quote(os.Getenv("RTLY_NO_STATS"))))
		serve(bufio.NewReader(input), out, conf)
	case "check", "test":
		record(conf, args[0], nil)

		if lines, found := data(args[0]+".json", ""); found {
			say(out, fmt.Sprintln(lines))
		}

		return conf.Exit
	default:
		return usage
	}

	return 0
}

func list() string {
	found, has := data("reply.list.json", "")
	if !has {
		return listed
	}

	raw, err := json.Marshal(found)
	if err != nil {
		panic(err)
	}

	return string(raw)
}

func say(out io.Writer, text string) {
	_, err := io.WriteString(out, text)
	if err != nil {
		panic(err)
	}
}

func record(conf config, method string, params json.RawMessage) {
	if conf.Log == "" {
		return
	}

	line, err := json.Marshal(
		message{JSONRPC: "", ID: nil, Method: method, Params: params, Result: nil},
	)
	if err != nil {
		panic(err)
	}

	file, err := os.OpenFile(conf.Log, os.O_APPEND|os.O_CREATE|os.O_WRONLY, private)
	if err != nil {
		panic(err)
	}

	_, err = file.Write(append(line, '\n'))
	if err != nil {
		panic(err)
	}

	err = file.Close()
	if err != nil {
		panic(err)
	}
}

func read(input *bufio.Reader) (message, error) {
	var (
		got    message
		length int
	)

	for {
		line, err := input.ReadString('\n')
		if err != nil {
			return got, fmt.Errorf("header: %w", err)
		}

		line = strings.TrimSpace(line)
		if line == "" {
			break
		}

		value, found := strings.CutPrefix(line, "Content-Length: ")
		if found {
			length, err = strconv.Atoi(value)
			if err != nil {
				return got, fmt.Errorf("length: %w", err)
			}
		}
	}

	body := make([]byte, length)

	_, err := io.ReadFull(input, body)
	if err != nil {
		return got, fmt.Errorf("body: %w", err)
	}

	err = json.Unmarshal(body, &got)
	if err != nil {
		return got, fmt.Errorf("message: %w", err)
	}

	return got, nil
}

// A held run is answered by the cancel alone, as a client that stops it expects.
type server struct {
	out  io.Writer
	root string
	held json.RawMessage
	conf config
	// silent says that another extension, or the user, has taken the code over.
	silent bool
}

func serve(input *bufio.Reader, out io.Writer, conf config) {
	serving := server{out: out, root: "", held: nil, conf: conf, silent: false}

	for {
		got, err := read(input)
		if err != nil || got.Method == "exit" {
			return
		}

		if got.Method == "" {
			continue
		}

		record(conf, got.Method, got.Params)
		serving.take(&got)
	}
}

// run reports whether the answer to got is held back.
func (s *server) run(got *message) bool {
	sent := string(got.Params)
	slow := got.Method == runTests

	switch {
	case slow:
		s.notify("rattlery/testEvent", "events.json")
	case strings.Contains(sent, "rattlery.server.acceptState"):
		s.notify("rattlery/viewChanged", "changed.record.json")
	default:
		slow = strings.Contains(sent, "rattlery.server.plantMistakes") &&
			!strings.Contains(sent, `"refused"`) ||
			strings.Contains(sent, `"slow"`)
	}

	if s.conf.Hold && slow {
		s.held = got.ID

		return true
	}

	return false
}

func (s *server) take(got *message) {
	switch got.Method {
	case "initialize":
		s.start(got.Params)
	case "initialized":
		s.notify("rattlery/viewChanged", "changed.json")
		s.notify("window/showMessage", "shown.json")
		s.ask("window/showMessageRequest", "ask.json")
	case "textDocument/didOpen":
		s.diagnose(got.Params)
	case runTests, executing:
		if s.run(got) {
			return
		}
	case "$/cancelRequest":
		if s.held != nil {
			send(
				s.out,
				map[string]any{versionField: rpcVersion, "id": s.held, "error": map[string]any{
					codeField: cancelled, messageField: "cancelled",
				}},
			)

			s.held = nil
		}
	default:
	}

	if got.ID != nil {
		s.reply(got)
	}
}

func (s *server) start(params json.RawMessage) {
	asked := opened(params)
	s.root = asked.RootURI

	if len(asked.Folders) > 0 {
		s.root = asked.Folders[0].URI
	}

	s.silent = asked.Options.Language == "off" ||
		asked.Options.Language != "on" && len(asked.Options.Others) > 0
}

// A run that the server gives up says why where its progress ends.
func (s *server) replaced(params json.RawMessage) {
	var asked struct {
		Token string `json:"workDoneToken"`
	}

	err := json.Unmarshal(params, &asked)
	if err != nil {
		panic(err)
	}

	if asked.Token == "" || !strings.Contains(string(params), `stopped.rt"`) {
		return
	}

	for _, value := range []map[string]any{
		{"kind": "report", messageField: "Trying the function."},
		{"kind": "end", messageField: "Stopped by a newer run or an edit."},
	} {
		send(s.out, map[string]any{
			versionField: rpcVersion, methodField: "$/progress",
			paramsField: map[string]any{"token": asked.Token, "value": value},
		})
	}
}

func (s *server) reply(got *message) {
	if got.Method == executing {
		s.replaced(got.Params)
	}

	reply := response(got, s.conf, s.root)
	if s.silent && strings.HasPrefix(got.Method, "textDocument/") {
		reply["result"] = nil
	}

	send(s.out, reply)
}

type textDocument struct {
	URI string `json:"uri"`
}

type options struct {
	Language string   `json:"language"`
	Others   []string `json:"others"`
}

type folder struct {
	URI string `json:"uri"`
}

type document struct {
	RootURI      string       `json:"rootUri"`
	Folders      []folder     `json:"workspaceFolders"`
	TextDocument textDocument `json:"textDocument"`
	Options      options      `json:"initializationOptions"`
}

type position struct {
	Line int `json:"line"`
}

type hovered struct {
	Position position `json:"position"`
}

func line(params json.RawMessage) int {
	var ask hovered

	err := json.Unmarshal(params, &ask)
	if err != nil {
		panic(err)
	}

	return ask.Position.Line
}

func opened(params json.RawMessage) document {
	var got document

	err := json.Unmarshal(params, &got)
	if err != nil {
		panic(err)
	}

	return got
}

func (s *server) diagnose(params json.RawMessage) {
	uri := opened(params).TextDocument.URI

	found, has := data("diagnostics.json", s.root)
	if has && !s.silent && manifest(s.root) && strings.HasSuffix(uri, "/lib.rt") {
		send(s.out, map[string]any{
			versionField: rpcVersion, methodField: "textDocument/publishDiagnostics",
			paramsField: map[string]any{"uri": uri, "diagnostics": found},
		})
	}
}

func (s *server) notify(method, file string) {
	list, found := data(file, s.root)
	if !found {
		return
	}

	all, isList := list.([]any)
	if !isList {
		panic(file + " holds no list")
	}

	for _, params := range all {
		send(
			s.out,
			map[string]any{versionField: rpcVersion, methodField: method, paramsField: params},
		)
	}
}

func (s *server) ask(method, file string) {
	params, found := data(file, s.root)
	if found {
		send(
			s.out,
			map[string]any{
				versionField: rpcVersion,
				"id":         file,
				methodField:  method,
				paramsField:  params,
			},
		)
	}
}

func send(out io.Writer, content map[string]any) {
	body, err := json.Marshal(content)
	if err != nil {
		panic(err)
	}

	say(out, fmt.Sprintf("Content-Length: %d\r\n\r\n%s", len(body), body))
}

func response(got *message, conf config, root string) map[string]any {
	reply := map[string]any{versionField: rpcVersion, "id": got.ID}
	sent := string(got.Params)

	switch {
	case strings.Contains(sent, `"refused"`):
		// A value that cannot be read, which another value mends.
		reply["error"] = map[string]any{codeField: -32602, messageField: "nothing was run: refused"}
	case strings.Contains(sent, `"closed"`):
		// Nothing a value can mend.
		reply["error"] = map[string]any{codeField: -32803, messageField: "the file is not open"}
	case strings.Contains(sent, `stopped.rt"`):
		reply["result"] = map[string]bool{"stopped": true}
	default:
		reply["result"] = answer(got.Method, got.Params, conf, root)
	}

	return reply
}

func capabilities(commands []string) map[string]any {
	offered := map[string]any{
		"positionEncoding": "utf-16",
		"textDocumentSync": map[string]any{
			"openClose": true,
			"change":    1,
			"save":      map[string]any{},
		},
		"hoverProvider":          true,
		"inlayHintProvider":      true,
		"completionProvider":     map[string]any{},
		"codeActionProvider":     true,
		"executeCommandProvider": map[string]any{"commands": commands},
	}

	for method, provider := range map[string]string{
		"textDocument/documentSymbol": "documentSymbolProvider",
		"textDocument/foldingRange":   "foldingRangeProvider",
		"textDocument/codeLens":       "codeLensProvider",
		"textDocument/formatting":     "documentFormattingProvider",
		"textDocument/definition":     "definitionProvider",
		"textDocument/references":     "referencesProvider",
		"textDocument/rename":         "renameProvider",
	} {
		if _, found := data(recorded(method), ""); found {
			offered[provider] = map[string]any{}
		}
	}

	return offered
}

func recorded(method string) string {
	return "lsp." + strings.ReplaceAll(method, "/", ".") + ".json"
}

func answer(method string, params json.RawMessage, conf config, root string) any {
	switch method {
	case "initialize":
		commands := make([]string, len(conf.Commands))
		for i, name := range conf.Commands {
			commands[i] = "rattlery.server." + name
		}

		return map[string]any{
			"capabilities": capabilities(commands),
			"serverInfo":   map[string]any{nameKey: "rtly", versionKey: conf.Version},
		}
	case executing:
		return execute(params, root)
	case "rattlery/view":
		page, found := view(params, root)
		if !found {
			return map[string]any{"title": "", "markdown": "No such view."}
		}

		return page
	case "rattlery/symbols":
		symbols, _ := data("symbols.json", root)

		return symbols
	case "rattlery/tests":
		tests, _ := data("tests.json", root)

		return tests
	case runTests:
		return map[string]any{}
	default:
		return written(method, params, root)
	}
}

// A hover file for one line wins, so a call into a package can answer unlike the rest.
func written(method string, params json.RawMessage, root string) any {
	if method == "textDocument/hover" {
		one := strings.TrimSuffix(recorded(method), ".json") + "." + strconv.Itoa(line(params))
		if found, has := data(one+".json", root); has {
			return found
		}
	}

	found, _ := data(recorded(method), root)

	return found
}

type argument struct {
	Query    string   `json:"query"`
	Packages []string `json:"packages"`
	DryRun   bool     `json:"dryRun"`
}

type request struct {
	Command   string     `json:"command"`
	Arguments []argument `json:"arguments"`
}

func execute(params json.RawMessage, root string) any {
	var call request

	err := json.Unmarshal(params, &call)
	if err != nil || len(call.Arguments) != 1 {
		return failure("expected one argument object")
	}

	if found, has := reply(&call, root); has {
		return found
	}

	switch {
	case call.Arguments[0].Query == "broken" || slices.Contains(call.Arguments[0].Packages, "broken"):
		return failure("the registry did not answer")
	case call.Command == "rattlery.server.search":
		return map[string]any{"packages": []map[string]any{{
			"owner": "github.com/rattlery", nameKey: "hex", "latest": latest,
			"description": "Hex text", "proof": "proved",
		}}}
	case call.Arguments[0].DryRun:
		return map[string]any{"dry_run": true, "warnings": []string{"hex is disputed"}}
	default:
		return done(call.Command)
	}
}

// A reply file replaces what the stand-in says by itself, but not a failure.
func reply(call *request, root string) (any, bool) {
	name := strings.TrimPrefix(call.Command, "rattlery.server.")
	if call.Arguments[0].DryRun {
		name += ".dry"
	}

	if call.Arguments[0].Query == "broken" {
		return nil, false
	}

	return data("reply."+name+".json", root)
}

func projectDone(command string) map[string]any {
	said := map[string]any{"lines": []string{"done " + command}}

	switch command {
	case "rattlery.server.newProject":
		return map[string]any{
			"folder": "file:///made/hello",
			"file":   "file:///made/hello/src/lib.rt",
		}
	case "rattlery.server.cacheClean":
		return map[string]any{"dir": "cache", "files": checked, "bytes": checked}
	case "rattlery.server.login", "rattlery.server.loginOpen":
		return map[string]any{"uri": "https://github.com/login/device", codeField: "AB-12"}
	case "rattlery.server.dryRun":
		return map[string]any{
			"dry_run": true, nameKey: hexName, versionKey: latest, "bytes": checked,
			"files": []map[string]any{{"path": "src/lib.rt", "size": checked}},
		}
	case "rattlery.server.ciPreview":
		return map[string]any{"file": "publish.yml", "text": "on: push\n"}
	default:
		return said
	}
}

func done(command string) map[string]any {
	switch command {
	case "rattlery.server.audit":
		return map[string]any{"checked": checked, "findings": []any{}, "notes": []any{}}
	case "rattlery.server.update":
		return map[string]any{"updated": []map[string]any{
			{nameKey: hexName, "from": "0.1.0", "to": "0.1.1", "weaker": 0},
		}}
	case "rattlery.server.remove":
		return map[string]any{"removed": []string{hexName}}
	case "rattlery.server.add":
		return map[string]any{
			"added":    []map[string]any{{nameKey: hexName, versionKey: latest}},
			"warnings": []string{"this folder has no MODULE.bazel."},
		}
	default:
		return projectDone(command)
	}
}

func failure(text string) any {
	return map[string]any{
		"error": map[string]any{codeField: "failed", messageField: text, "exit": 1},
	}
}
