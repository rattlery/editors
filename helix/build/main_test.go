package main

import (
	"errors"
	"io/fs"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
)

func read(t *testing.T, from fs.FS, name string) string {
	t.Helper()

	data, err := fs.ReadFile(from, name)
	if err != nil {
		t.Fatal(err)
	}

	return string(data)
}

func TestHelixGrammarPinsMatchZed(t *testing.T) {
	t.Parallel()

	repo := os.DirFS("../..")
	pins := regexp.MustCompile(`[0-9a-f]{40}`)
	zed := pins.FindAllString(read(t, repo, "zed/extension.toml"), -1)
	helix := pins.FindAllString(read(t, repo, "helix/languages.toml"), -1)

	if !slices.Equal(zed, helix) {
		t.Fatalf("zed pins %v, helix pins %v", zed, helix)
	}
}

func TestHelixBuild(t *testing.T) {
	t.Parallel()

	out := t.TempDir()

	kept, err := build(os.DirFS("../.."), out)
	if err != nil || kept {
		t.Fatal(kept, err)
	}

	written := os.DirFS(out)
	highlights := read(t, written, "runtime/queries/rattle/highlights.scm")

	for name := range helixNames() {
		if regexp.MustCompile(regexp.QuoteMeta(name) + `([^a-z_.]|$)`).MatchString(highlights) {
			t.Errorf("%s was not renamed", name)
		}
	}

	if !strings.Contains(highlights, "@variable.other.member") {
		t.Error("no member capture")
	}

	read(t, written, "runtime/queries/rattle/textobjects.scm")
	read(t, written, "runtime/queries/antt/indents.scm")

	kept, err = build(os.DirFS("../.."), out)
	if err != nil || !kept {
		t.Fatal("an existing languages.toml must be kept", kept, err)
	}
}

func TestHelixBuildNeedsOut(t *testing.T) {
	t.Parallel()

	_, err := build(os.DirFS("."), "")
	if !errors.Is(err, errNoOut) {
		t.Fatal(err)
	}
}
