// Command build writes the Sublime Text package: the syntaxes made from grammar/ and the files of package/.
//
//	go run ./sublime/build -out <dir>
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

type capture struct {
	Name string `json:"name"`
}

type rule struct {
	Include       string             `json:"include"`
	Name          string             `json:"name"`
	Match         string             `json:"match"`
	Begin         string             `json:"begin"`
	End           string             `json:"end"`
	Captures      map[string]capture `json:"captures"`
	BeginCaptures map[string]capture `json:"beginCaptures"`
	EndCaptures   map[string]capture `json:"endCaptures"`
	Patterns      []rule             `json:"patterns"`
}

type grammar struct {
	Repository map[string]rule `json:"repository"`
	ScopeName  string          `json:"scopeName"`
	Patterns   []rule          `json:"patterns"`
}

type syntax struct {
	source, name, extension string
}

const private = 0o600

var errNoOut = errors.New("-out is needed")

func main() {
	out := flag.String("out", "", "the folder to write the package into")
	root := flag.String("root", ".", "the folder of this repository")

	flag.Parse()

	err := build(*root, *out)
	if err != nil {
		_, _ = fmt.Fprintln(os.Stderr, err)

		os.Exit(1)
	}
}

func build(root, out string) error {
	if out == "" {
		return errNoOut
	}

	err := os.CopyFS(out, os.DirFS(filepath.Join(root, "sublime", "package")))
	if err != nil && !errors.Is(err, fs.ErrExist) {
		return fmt.Errorf("copy the package: %w", err)
	}

	for _, one := range []syntax{{"rattle", "Rattle", "rt"}, {"antt", "AnTT", "antt"}} {
		err = convert(root, out, one)
		if err != nil {
			return err
		}
	}

	return nil
}

func convert(root, out string, one syntax) error {
	//nolint:gosec // the grammar of the folder the caller names
	data, err := os.ReadFile(
		filepath.Join(root, "grammar", "syntaxes", one.source+".tmLanguage.json"),
	)
	if err != nil {
		return fmt.Errorf("read the grammar: %w", err)
	}

	var from grammar

	err = json.Unmarshal(data, &from)
	if err != nil {
		return fmt.Errorf("parse the grammar of %s: %w", one.name, err)
	}

	text := &strings.Builder{}
	fmt.Fprintf(
		text,
		"%%YAML 1.2\n---\nname: %s\nfile_extensions: [%s]\nscope: %s\nversion: 2\ncontexts:\n",
		one.name,
		one.extension,
		from.ScopeName,
	)

	write(text, "  main:\n", from.Patterns)

	for _, key := range slices.Sorted(maps.Keys(from.Repository)) {
		entry := from.Repository[key]
		if entry.Match == "" && entry.Begin == "" {
			write(text, "  "+key+":\n", entry.Patterns)
		} else {
			write(text, "  "+key+":\n", []rule{entry})
		}
	}

	err = os.WriteFile(
		filepath.Join(out, one.name+".sublime-syntax"),
		[]byte(text.String()),
		private,
	)
	if err != nil {
		return fmt.Errorf("write the syntax: %w", err)
	}

	return nil
}

func write(text *strings.Builder, head string, rules []rule) {
	_, _ = text.WriteString(head)

	for index := range rules {
		item(text, "    ", &rules[index])
	}
}

func quote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

func item(text *strings.Builder, pad string, from *rule) {
	switch {
	case from.Include != "":
		target, local := strings.CutPrefix(from.Include, "#")
		if !local {
			target = "scope:" + target
		}

		fmt.Fprintf(text, "%s- include: %s\n", pad, target)
	case from.Match != "":
		fmt.Fprintf(text, "%s- match: %s\n", pad, quote(from.Match))
		scopes(text, pad+"  ", from.Name, from.Captures)
	case from.Begin != "":
		pushed(text, pad, from)
	default:
		for index := range from.Patterns {
			item(text, pad, &from.Patterns[index])
		}
	}
}

func pushed(text *strings.Builder, pad string, from *rule) {
	fmt.Fprintf(text, "%s- match: %s\n", pad, quote(from.Begin))
	scopes(text, pad+"  ", "", from.BeginCaptures)
	fmt.Fprintf(text, "%s  push:\n", pad)

	inner := pad + "    "
	if from.Name != "" {
		fmt.Fprintf(text, "%s- meta_scope: %s\n", inner, from.Name)
	}

	fmt.Fprintf(text, "%s- match: %s\n", inner, quote(from.End))
	scopes(text, inner+"  ", "", from.EndCaptures)
	fmt.Fprintf(text, "%s  pop: true\n", inner)

	for index := range from.Patterns {
		item(text, inner, &from.Patterns[index])
	}
}

func scopes(text *strings.Builder, pad, name string, captures map[string]capture) {
	whole := strings.TrimSpace(name + " " + captures["0"].Name)
	if whole != "" {
		fmt.Fprintf(text, "%sscope: %s\n", pad, whole)
	}

	var groups []int

	for key := range captures {
		number, err := strconv.Atoi(key)
		if err == nil && number > 0 {
			groups = append(groups, number)
		}
	}

	if len(groups) == 0 {
		return
	}

	slices.Sort(groups)
	fmt.Fprintf(text, "%scaptures:\n", pad)

	for _, number := range groups {
		fmt.Fprintf(text, "%s  %d: %s\n", pad, number, captures[strconv.Itoa(number)].Name)
	}
}
