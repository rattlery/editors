// Command build writes the Helix files into a folder, from the repository root.
//
//	build -out <dir>    usually the Helix config folder
package main

import (
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
)

const (
	folder = 0o755
	file   = 0o644
)

var errNoOut = errors.New("usage: build -out <dir>, from the repository root")

// helixNames maps the captures of queries/ to the scopes that Helix themes know.
func helixNames() map[string]string {
	return map[string]string{
		"@variant":          "@type.enum.variant",
		"@property":         "@variable.other.member",
		"@comment.doc":      "@comment.block.documentation",
		"@boolean":          "@constant.builtin.boolean",
		"@number":           "@constant.numeric",
		"@string.escape":    "@constant.character.escape",
		"@variable.special": "@variable.builtin",
	}
}

func main() {
	log.SetFlags(0)

	out := flag.String("out", "", "the folder to write into")

	flag.Parse()

	kept, err := build(os.DirFS("."), *out)
	if err != nil {
		log.Fatal(err)
	}

	if kept {
		log.Printf(
			"%s is there and stays: add helix/languages.toml to it by hand",
			filepath.Join(*out, "languages.toml"),
		)
	}
}

func rename(query []byte) []byte {
	names := helixNames()
	capture := regexp.MustCompile(`@[a-z_][a-z_.]*`)

	return capture.ReplaceAllFunc(query, func(name []byte) []byte {
		if to, ok := names[string(name)]; ok {
			return []byte(to)
		}

		return name
	})
}

func asIs(data []byte) []byte {
	return data
}

// build writes the files and reports whether a languages.toml was already there.
func build(repo fs.FS, out string) (bool, error) {
	if out == "" {
		return false, errNoOut
	}

	err := os.MkdirAll(out, folder)
	if err != nil {
		return false, fmt.Errorf("make the folder: %w", err)
	}

	into, err := os.OpenRoot(out)
	if err != nil {
		return false, fmt.Errorf("open the folder: %w", err)
	}

	defer func() {
		closed := into.Close()
		if closed != nil {
			log.Print(closed)
		}
	}()

	err = fs.WalkDir(repo, "helix/runtime", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}

		return copyFile(repo, name, into, strings.TrimPrefix(name, "helix/"), asIs)
	})
	if err != nil {
		return false, fmt.Errorf("copy the Helix queries: %w", err)
	}

	err = copyShared(repo, into)
	if err != nil {
		return false, err
	}

	_, err = into.Stat("languages.toml")
	if err == nil {
		return true, nil
	}

	return false, copyFile(repo, "helix/languages.toml", into, "languages.toml", asIs)
}

func copyShared(repo fs.FS, into *os.Root) error {
	for _, name := range []string{"rattle/highlights.scm", "rattle/injections.scm", "antt/highlights.scm"} {
		target := path.Join("runtime", "queries", name)

		err := copyFile(repo, path.Join("queries", name), into, target, rename)
		if err != nil {
			return err
		}
	}

	return nil
}

func copyFile(
	repo fs.FS,
	from string,
	into *os.Root,
	target string,
	change func([]byte) []byte,
) error {
	data, err := fs.ReadFile(repo, from)
	if err != nil {
		return fmt.Errorf("read: %w", err)
	}

	err = into.MkdirAll(path.Dir(target), folder)
	if err != nil {
		return fmt.Errorf("make the folder: %w", err)
	}

	err = into.WriteFile(target, change(data), file)
	if err != nil {
		return fmt.Errorf("write: %w", err)
	}

	return nil
}
