package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"runtime/debug"
	"slices"
	"strings"

	"github.com/google/licensecheck"
	"github.com/rattlery/editors/scripts/internal/release"
)

// Beside the program in every platform package.
const noticesName = "THIRD-PARTY-NOTICES.txt"

var (
	licenceFile = regexp.MustCompile(`(?i)^(un)?(licen[cs]e|copying)([._-].*)?$`)
	noticeFile  = regexp.MustCompile(`(?i)^(notice|patents|copyright|authors)([._-].*)?$`)
)

// notices has the licence and notice files of everything that is compiled into the program.
func (p packer) notices(ctx context.Context, dir, program string) (string, error) {
	info, err := p.info(program)
	if err != nil {
		return "", fmt.Errorf("build info: %w", err)
	}

	var out strings.Builder

	goVersion, _, _ := strings.Cut(info.GoVersion, " ")
	// The toolchain module has the licence of the standard library and runtime that were used.
	var std debug.Module

	std.Path, std.Version = "golang.org/toolchain", "v0.0.1-"+goVersion+".linux-amd64"

	folder, err := p.source(ctx, dir, &std)
	if err != nil {
		return "", err
	}

	// The toolchain holds far more than what is compiled in, so only these two count.
	for _, name := range []string{"LICENSE", "PATENTS"} {
		_, err = addFile(&out, os.DirFS(folder), name, &std)
		if err != nil {
			return "", fmt.Errorf("%w: Go's own licence: %w", release.ErrRefused, err)
		}
	}

	for _, module := range append([]*debug.Module{&info.Main}, info.Deps...) {
		if module.Replace != nil {
			module = module.Replace
		}

		folder, err = p.source(ctx, dir, module)
		if err != nil {
			return "", err
		}

		err = addNotices(&out, folder, module)
		if err != nil {
			return "", err
		}
	}

	return out.String(), nil
}

// source downloads a module, which go checks against the checksum database, and compares the
// checksum with the one in the program.
func (p packer) source(ctx context.Context, dir string, module *debug.Module) (string, error) {
	name := module.Path + "@" + module.Version

	said, err := p.run(ctx, dir, "go", "mod", "download", "-json", name)
	if err != nil {
		return "", fmt.Errorf("%w: no source for %s: %w", release.ErrRefused, name, err)
	}

	var got struct {
		Dir string `json:"Dir"` //nolint:tagliatelle // go's field name
		Sum string `json:"Sum"` //nolint:tagliatelle // go's field name
	}

	err = json.Unmarshal(said, &got)
	if err != nil {
		return "", fmt.Errorf("%s: %w", name, err)
	}

	if module.Sum != "" && got.Sum != module.Sum {
		return "", fmt.Errorf("%w: %s has checksum %s, the program was built with %s",
			release.ErrRefused, name, got.Sum, module.Sum)
	}

	return got.Dir, nil
}

// addNotices takes every licence file of a module, since parts of it can have their own.
func addNotices(out *strings.Builder, folder string, module *debug.Module) error {
	files := os.DirFS(folder)
	found := false

	err := fs.WalkDir(files, ".", func(name string, entry fs.DirEntry, err error) error {
		switch {
		case err != nil:
			return err
		case entry.IsDir() && entry.Name() == "testdata":
			return fs.SkipDir
		case entry.IsDir() || filepath.Ext(name) == ".go":
			return nil
		}

		licence, err := addFile(out, files, name, module)
		found = found || licence

		return err
	})
	if err != nil {
		return fmt.Errorf("%s: %w", module.Path, err)
	}

	if !found {
		return fmt.Errorf("%w: %s has no licence file to ship", release.ErrRefused, module.Path)
	}

	return nil
}

// addFile adds the file if it is a licence or a notice, and says whether it is a licence.
func addFile(out *strings.Builder, files fs.FS, name string, module *debug.Module) (bool, error) {
	licence := licenceFile.MatchString(path.Base(name))
	if !licence && !noticeFile.MatchString(path.Base(name)) {
		return false, nil
	}

	text, err := fs.ReadFile(files, name)
	if err != nil {
		return false, fmt.Errorf("%s: %w", name, err)
	}

	if licence {
		err = check(text)
		if err != nil {
			return false, fmt.Errorf("%s: %w", name, err)
		}
	}

	fmt.Fprintf(out, "%s %s: %s\n\n%s\n\n", module.Path, module.Version, name, text)

	return licence, nil
}

func check(text []byte) error {
	// Each asks for no more than its text. CC-BY-4.0 covers documents only, in the MCP SDK's file.
	// MPL and others that ask for more stay out, so that packing stops and someone looks.
	allowed := []string{"Apache-2.0", "MIT", "BSD-2-Clause", "BSD-3-Clause", "ISC", "CC-BY-4.0"}

	matches := licensecheck.Scan(text).Match
	if len(matches) == 0 {
		return fmt.Errorf("%w: unknown licence", release.ErrRefused)
	}

	for _, match := range matches {
		if !slices.Contains(allowed, match.ID) {
			return fmt.Errorf("%w: under %s, which may not ship", release.ErrRefused, match.ID)
		}
	}

	return nil
}
