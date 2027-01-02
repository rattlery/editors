// Command pack builds the VS Code packages with a verified rtly inside, and the checksums of a release.
//
//	pack vsix            build the packages into dist/
//	pack sums            write dist/checksums.txt
package main

import (
	"context"
	"crypto/sha256"
	"debug/buildinfo"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"strings"

	"github.com/rattlery/core/hybrid"
	"github.com/rattlery/editors/scripts/internal/release"
)

const (
	private    = 0o644
	executable = 0o755
)

var errUsage = errors.New("usage: pack vsix|sums, from the repository root")

type packer struct {
	run  release.Runner
	info func(path string) (*debug.BuildInfo, error)
	key  hybrid.PublicKey
	root string
	// host is the platform this runs on, as GOOS/GOARCH.
	host string
}

func main() {
	log.SetFlags(0)

	err := start(context.Background(), os.Args[1:])
	if err != nil {
		log.Fatal(err)
	}
}

func start(ctx context.Context, args []string) error {
	key, err := release.RootKey()
	if err != nil {
		return fmt.Errorf("pack: %w", err)
	}

	root, err := os.Getwd()
	if err != nil {
		return fmt.Errorf("pack: %w", err)
	}

	job := packer{
		run: release.Run, key: key, root: root, host: runtime.GOOS + "/" + runtime.GOARCH,
		info: buildinfo.ReadFile,
	}

	switch strings.Join(args, " ") {
	case "vsix":
		return job.vsix(ctx)
	case "sums":
		return job.sums()
	default:
		return errUsage
	}
}

func (p packer) version() (string, error) {
	raw, err := os.ReadFile(filepath.Join(p.root, "vscode", "package.json"))
	if err != nil {
		return "", fmt.Errorf("package.json: %w", err)
	}

	var manifest struct {
		Version string `json:"version"`
	}

	err = json.Unmarshal(raw, &manifest)
	if err != nil {
		return "", fmt.Errorf("package.json: %w", err)
	}

	err = release.CheckTag("v" + manifest.Version)
	if err != nil {
		return "", fmt.Errorf("package.json: %w", err)
	}

	return manifest.Version, nil
}

// rtly downloads and verifies the pinned release and returns its tag and the folder with the archives.
func (p packer) rtly(ctx context.Context, dir string) (string, error) {
	tag, err := release.Pin(p.root)
	if err != nil {
		return "", fmt.Errorf("pack: %w", err)
	}

	targets := release.Targets(tag)
	archives := make([]string, 0, len(targets))

	for _, target := range targets {
		archives = append(archives, target.Archive)
	}

	wanted := append([]string{release.SumsName, release.SigName}, archives...)

	err = release.Download(ctx, p.run, release.RtlyRepo, tag, dir, wanted)
	if err != nil {
		return "", fmt.Errorf("rtly %s: %w", tag, err)
	}

	err = release.Verify(ctx, p.run, p.key, release.Rtly, tag, dir, archives)
	if err != nil {
		return "", fmt.Errorf("rtly %s: %w", tag, err)
	}

	return tag, nil
}

func (p packer) vsix(ctx context.Context) error {
	version, err := p.version()
	if err != nil {
		return err
	}

	downloads, err := os.MkdirTemp("", "editors-rtly-*")
	if err != nil {
		return fmt.Errorf("temp folder: %w", err)
	}

	defer func() { _ = os.RemoveAll(downloads) }() //nolint:errcheck // only downloads are in it

	tag, err := p.rtly(ctx, downloads)
	if err != nil {
		return err
	}

	dist := filepath.Join(p.root, "dist")

	err = os.MkdirAll(dist, executable)
	if err != nil {
		return fmt.Errorf("dist: %w", err)
	}

	bin := filepath.Join(p.root, "vscode", "bin")

	for _, target := range release.Targets(tag) {
		err = p.target(
			ctx,
			downloads,
			tag,
			filepath.Join(dist, release.VSIXName(version, target.Name)),
			target,
		)
		if err != nil {
			return err
		}
	}

	err = os.RemoveAll(bin)
	if err != nil {
		return fmt.Errorf("clear bin: %w", err)
	}

	return p.pack(ctx, filepath.Join(dist, release.VSIXName(version, "")))
}

func (p packer) target(
	ctx context.Context,
	downloads, tag, out string,
	target release.Target,
) error {
	bin := filepath.Join(p.root, "vscode", "bin")

	err := stage(bin, downloads, tag, target)
	if err != nil {
		return err
	}

	if target.Name == "linux-x64" {
		err = p.servesEditors(ctx, filepath.Join(bin, target.Binary), tag)
		if err != nil {
			return err
		}
	}

	text, err := p.notices(ctx, downloads, filepath.Join(bin, target.Binary))
	if err != nil {
		return fmt.Errorf("%s: %w", target.Name, err)
	}

	err = os.WriteFile(filepath.Join(bin, noticesName), []byte(text), private)
	if err != nil {
		return fmt.Errorf("%s: %w", target.Name, err)
	}

	return p.pack(ctx, out, "--target", target.Name)
}

func stage(bin, downloads, tag string, target release.Target) error {
	archive, err := release.Read(downloads, target.Archive)
	if err != nil {
		return fmt.Errorf("%s: %w", target.Name, err)
	}

	program, err := release.Extract(target.Archive, archive, target.Binary)
	if err != nil {
		return fmt.Errorf("%s: %w", target.Name, err)
	}

	err = os.RemoveAll(bin)
	if err != nil {
		return fmt.Errorf("clear bin: %w", err)
	}

	err = os.MkdirAll(bin, executable)
	if err != nil {
		return fmt.Errorf("bin: %w", err)
	}

	//nolint:gosec // a program has to be executable
	err = os.WriteFile(filepath.Join(bin, target.Binary), program, executable)
	if err != nil {
		return fmt.Errorf("%s: %w", target.Name, err)
	}

	err = os.WriteFile(filepath.Join(bin, "version"), []byte(tag+"\n"), private)
	if err != nil {
		return fmt.Errorf("%s: %w", target.Name, err)
	}

	return nil
}

// An rtly without "lsp" must never be packed. Only the Linux x64 runner can run the binary to see.
func (p packer) servesEditors(ctx context.Context, program, tag string) error {
	if p.host != "linux/amd64" {
		return fmt.Errorf(
			"%w: pack on linux/amd64, which can prove that rtly %s serves editors",
			release.ErrRefused,
			tag,
		)
	}

	_, err := p.run(ctx, "", program, "help", "lsp")
	if err != nil {
		return fmt.Errorf("%w: rtly %s has no \"lsp\" command: %w", release.ErrRefused, tag, err)
	}

	return nil
}

func (p packer) pack(ctx context.Context, out string, more ...string) error {
	args := append([]string{"--no-install", "vsce", "package", "--out", out}, more...)

	_, err := p.run(ctx, filepath.Join(p.root, "vscode"), "npx", args...)
	if err != nil {
		return fmt.Errorf("package %s: %w", filepath.Base(out), err)
	}

	return nil
}

func (p packer) sums() error {
	version, err := p.version()
	if err != nil {
		return err
	}

	dist := filepath.Join(p.root, "dist")

	tag, err := release.Pin(p.root)
	if err != nil {
		return fmt.Errorf("sums: %w", err)
	}

	var lines strings.Builder

	for _, name := range append(release.Packages(version, tag), release.SublimeName, release.SPDXName) {
		data, readErr := release.Read(dist, name)
		if readErr != nil {
			return fmt.Errorf("sums: %w", readErr)
		}

		sum := sha256.Sum256(data)
		fmt.Fprintf(&lines, "%s  %s\n", hex.EncodeToString(sum[:]), name)
	}

	err = os.WriteFile(filepath.Join(dist, release.SumsName), []byte(lines.String()), private)
	if err != nil {
		return fmt.Errorf("sums: %w", err)
	}

	return nil
}
