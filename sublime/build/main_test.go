package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSublimeBuild(t *testing.T) {
	t.Parallel()

	out := t.TempDir()

	err := build(filepath.Join("..", ".."), out)
	if err != nil {
		t.Fatal(err)
	}

	for name, want := range map[string]string{
		"Rattle.sublime-syntax":     "scope: source.rattle",
		"AnTT.sublime-syntax":       "scope: source.antt",
		"plugin.py":                 "class Rattlery(LspPlugin)",
		"Rattlery.sublime-settings": "source.rattle",
		".python-version":           "3.8",
	} {
		data, err := os.ReadFile(filepath.Join(out, name)) //nolint:gosec // a file this test wrote
		if err != nil {
			t.Fatal(err)
		}

		if !strings.Contains(string(data), want) {
			t.Errorf("%s does not hold %q", name, want)
		}
	}
}

func TestSublimeBuildNeedsOut(t *testing.T) {
	t.Parallel()

	err := build(".", "")
	if !errors.Is(err, errNoOut) {
		t.Fatalf("got %v", err)
	}
}
