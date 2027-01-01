// Package helix_test drives a real Helix in tmux, set up as helix/README.md says.
package helix_test

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

const (
	private = 0o644
	folder  = 0o755
	patient = 30 * time.Second
	pause   = 300 * time.Millisecond
)

func needHelix(t *testing.T) {
	t.Helper()

	if os.Getenv("HELIX_SMOKE") == "" {
		t.Skip("set HELIX_SMOKE with hx, tmux and rtly in PATH")
	}
}

func output(t *testing.T, command *exec.Cmd) string {
	t.Helper()

	out, err := command.CombinedOutput()
	if err != nil {
		t.Fatalf("%v: %v\n%s", command.Args, err, out)
	}

	return string(out)
}

//nolint:gosec // the test runs its own arguments
func tmux(t *testing.T, args ...string) string {
	t.Helper()

	return output(
		t,
		exec.CommandContext(context.WithoutCancel(t.Context()), "tmux", args...),
	)
}

//nolint:gosec // the test runs its own arguments
func TestHelixHealth(t *testing.T) {
	needHelix(t)
	t.Parallel()

	for _, language := range []string{"rattle", "antt"} {
		out := output(
			t,
			exec.CommandContext(t.Context(), "hx", "--health", language),
		)
		out = regexp.MustCompile("\x1b\\[[0-9;]*m").ReplaceAllString(out, "")
		t.Log(out)

		want := []string{
			"✓ rtly",
			"Tree-sitter parser: ✓",
			"Highlight queries: ✓",
			"Textobject queries: ✓",
			"Indent queries: ✓",
		}
		for _, line := range want {
			if !strings.Contains(out, line) {
				t.Errorf("%s: %q is missing", language, line)
			}
		}
	}
}

type helix struct {
	t             *testing.T
	session, path string
	log           string
	lines         []string
}

func open(t *testing.T, session string) *helix {
	t.Helper()

	source, err := os.ReadFile(filepath.Join("..", "tests", "projects", "hex", "src", "lib.rt"))
	if err != nil {
		t.Fatal(err)
	}

	dir := t.TempDir()

	err = os.MkdirAll(filepath.Join(dir, "src"), folder)
	if err != nil {
		t.Fatal(err)
	}

	toml := "name = \"github.com/example/smoke\"\nversion = \"0.1.0\"\n"
	files := map[string]string{"rtly.toml": toml, "src/lib.rt": string(source)}

	for name, text := range files {
		err = os.WriteFile(filepath.Join(dir, name), []byte(text), private)
		if err != nil {
			t.Fatal(err)
		}
	}

	editor := &helix{
		t: t, session: session,
		path: filepath.Join(dir, "src", "lib.rt"), log: filepath.Join(dir, "helix.log"),
		lines: strings.Split(string(source), "\n"),
	}
	tmux(t, "new-session", "-d", "-s", session, "-x", "200", "-y", "50", "-c", dir,
		"hx", "-v", "--log", editor.log, "src/lib.rt")
	t.Cleanup(editor.close)
	editor.wait("lib.rt")

	return editor
}

//nolint:gosec // the test runs its own arguments
func (editor *helix) close() {
	if editor.t.Failed() {
		log, err := os.ReadFile(editor.log)
		editor.t.Log(editor.screen(), err, string(log))
	}

	err := exec.CommandContext(context.Background(), "tmux", "kill-session", "-t", editor.session).
		Run()
	if err != nil {
		editor.t.Log(err)
	}
}

func (editor *helix) screen() string {
	return tmux(editor.t, "capture-pane", "-p", "-t", editor.session)
}

func (editor *helix) keys(keys ...string) {
	for _, key := range keys {
		tmux(editor.t, "send-keys", "-t", editor.session, key)
		time.Sleep(pause)
	}
}

func (editor *helix) wait(text string) {
	editor.t.Helper()

	for end := time.Now().Add(patient); time.Now().Before(end); time.Sleep(pause) {
		if strings.Contains(editor.screen(), text) {
			return
		}
	}

	editor.t.Fatalf("%q never showed", text)
}

// line is the number of the first line that holds text, counted from 1.
func (editor *helix) line(text string) int {
	editor.t.Helper()

	found := slices.IndexFunc(
		editor.lines,
		func(line string) bool { return strings.Contains(line, text) },
	)
	if found < 0 {
		editor.t.Fatalf("no line holds %q", text)
	}

	return found + 1
}

func (editor *helix) jump(line int) {
	editor.keys(":goto "+strconv.Itoa(line), "Enter")
}

func (editor *helix) saved() string {
	editor.t.Helper()
	editor.keys(":write!", "Enter")
	time.Sleep(pause)

	data, err := os.ReadFile(editor.path)
	if err != nil {
		editor.t.Fatal(err)
	}

	return string(data)
}

func (editor *helix) noQueryErrors() {
	editor.t.Helper()

	data, err := os.ReadFile(editor.log)
	if err != nil {
		editor.t.Fatal(err)
	}

	bad := regexp.MustCompile(
		`(?im)^.*(ERROR|WARN).*(query|queries|highlight|indent|textobject|grammar).*$`,
	)

	found := slices.DeleteFunc(bad.FindAllString(string(data), -1), func(line string) bool {
		return strings.Contains(line, "editor warning:")
	})
	if len(found) > 0 {
		editor.t.Error(strings.Join(found, "\n"))
	}
}

func TestHelixTextObject(t *testing.T) {
	needHelix(t)
	t.Parallel()

	editor := open(t, "textobject")
	editor.jump(editor.line("n + n"))
	editor.keys("m", "a", "f", "d")

	if got := editor.saved(); strings.Contains(got, "fn twice") ||
		!strings.Contains(got, "fn clamp") {
		t.Error("maf did not take the function:\n", got)
	}

	editor.noQueryErrors()
}

func TestHelixIndent(t *testing.T) {
	needHelix(t)
	t.Parallel()

	editor := open(t, "indent")
	editor.jump(editor.line("ensures { result <= limit }") + 1)
	editor.keys("o", "marker", "Escape")

	if got := editor.saved(); !strings.Contains(got, "\n    marker\n") {
		t.Error("no indent inside the block:\n", got)
	}

	editor.noQueryErrors()
}

func TestHelixServer(t *testing.T) {
	needHelix(t)
	t.Parallel()

	editor := open(t, "server")
	call := editor.line("let width = clamp")
	target := " " + strconv.Itoa(editor.line("pub fn clamp")) + ":"

	for end := time.Now().Add(patient); ; {
		editor.jump(call)
		editor.keys("g", "h", "/clamp", "Enter", "g", "d")

		if strings.Contains(editor.screen(), target) {
			break
		}

		if time.Now().After(end) {
			t.Fatal("definition never arrived")
		}

		time.Sleep(time.Second)
	}

	editor.jump(call)
	editor.keys("g", "h", "/clamp", "Enter", "Space", "k")
	editor.wait("limit > 0")
	editor.noQueryErrors()
}
