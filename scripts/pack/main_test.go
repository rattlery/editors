package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime/debug"
	"slices"
	"strings"
	"testing"

	"github.com/rattlery/core/hybrid"
	core "github.com/rattlery/core/release"
	"github.com/rattlery/editors/scripts/internal/release"
)

var errNoLSP = errors.New("unknown command")

func archive(t *testing.T, target release.Target) []byte {
	t.Helper()

	var out bytes.Buffer

	if strings.HasSuffix(target.Archive, ".zip") {
		writer := zip.NewWriter(&out)

		file, err := writer.Create(target.Binary)
		if err == nil {
			_, err = file.Write([]byte(target.Name))
		}

		err = errors.Join(err, writer.Close())
		if err != nil {
			t.Fatal(err)
		}

		return out.Bytes()
	}

	compressor := gzip.NewWriter(&out)
	writer := tar.NewWriter(compressor)

	//nolint:exhaustruct_v5 // the other header fields are optional
	err := writer.WriteHeader(&tar.Header{
		Name: target.Binary, Typeflag: tar.TypeReg, Size: int64(len(target.Name)), Mode: 0o755,
	})
	if err == nil {
		_, err = writer.Write([]byte(target.Name))
	}

	err = errors.Join(err, writer.Close(), compressor.Close())
	if err != nil {
		t.Fatal(err)
	}

	return out.Bytes()
}

// A stand-in for gh, npx and the rtly on the runner, over a release signed with a throwaway key.
type world struct {
	t       *testing.T
	assets  map[string][]byte
	licence string
	sum     string
	packed  []string
	staged  []string
	notices []string
	noLSP   bool
}

func (env *world) run(_ context.Context, dir, program string, args ...string) ([]byte, error) {
	switch {
	case program == "gh" && args[0] == "release":
		return env.release(args), nil
	case program == "npx":
		out := filepath.Base(args[slices.Index(args, "--out")+1])
		env.packed = append(env.packed, out)

		binary, err := release.Read(dir, "bin/rtly")
		if err != nil {
			binary = windowsBinary(dir)
		}

		env.staged = append(env.staged, string(binary))

		notices, err := release.Read(dir, "bin/"+noticesName)
		if err == nil {
			env.notices = append(env.notices, string(notices))
		}
	case program == "go":
		return env.module(), nil
	case slices.Equal(args, []string{"help", "lsp"}) && env.noLSP:
		return nil, errNoLSP
	default:
	}

	return nil, nil
}

func (env *world) release(args []string) []byte {
	if args[1] == "view" {
		return []byte(`{"isDraft":false}`)
	}

	into := args[slices.Index(args, "--dir")+1]

	for name, data := range env.assets {
		err := os.WriteFile(filepath.Join(into, name), data, 0o600)
		if err != nil {
			env.t.Fatal(err)
		}
	}

	return nil
}

func (env *world) module() []byte {
	dir := env.t.TempDir()

	if env.licence != "" {
		for _, name := range []string{"LICENSE", "PATENTS"} {
			err := os.WriteFile(filepath.Join(dir, name), []byte(env.licence), 0o600)
			if err != nil {
				env.t.Fatal(err)
			}
		}
	}

	said, err := json.Marshal(map[string]string{"Dir": dir, "Sum": env.sum})
	if err != nil {
		env.t.Fatal(err)
	}

	return said
}

//nolint:exhaustruct_v5 // only what the notices read
func buildInfo(string) (*debug.BuildInfo, error) {
	return &debug.BuildInfo{
		GoVersion: "go1.27.5",
		Main:      debug.Module{Path: "example.com/rtly", Version: "v0.1.0"},
		Deps:      []*debug.Module{{Path: "example.com/dep", Version: "v1.0.0", Sum: "h1:built"}},
	}, nil
}

// The plain package has no program at all.
func windowsBinary(dir string) []byte {
	data, err := release.Read(dir, "bin/rtly.exe")
	if err != nil {
		return nil
	}

	return data
}

func setup(t *testing.T, pinned string) (*world, packer) {
	t.Helper()

	_, key, err := hybrid.Generate()
	if err != nil {
		t.Fatal(err)
	}

	licence, err := os.ReadFile(filepath.Join("..", "..", "LICENSE"))
	if err != nil {
		t.Fatal(err)
	}

	env := &world{
		t: t, assets: map[string][]byte{}, packed: nil, staged: nil, noLSP: false,
		licence: string(licence), sum: "h1:built", notices: nil,
	}

	var sums strings.Builder

	for _, target := range release.Targets(pinned) {
		data := archive(t, target)
		env.assets[target.Archive] = data
		sum := sha256.Sum256(data)
		fmt.Fprintf(&sums, "%s  %s\n", hex.EncodeToString(sum[:]), target.Archive)
	}

	envelope, err := core.Sign(key, pinned, []byte(sums.String()))
	if err != nil {
		t.Fatal(err)
	}

	env.assets[release.SumsName] = []byte(sums.String())
	env.assets[release.SigName] = envelope

	root := t.TempDir()

	for name, text := range map[string]string{
		"rtly.version": pinned + "\n", filepath.Join("vscode", "package.json"): `{"version":"0.1.0"}`,
	} {
		path := filepath.Join(root, name)

		err = errors.Join(
			os.MkdirAll(filepath.Dir(path), 0o750),
			os.WriteFile(path, []byte(text), 0o600),
		)
		if err != nil {
			t.Fatal(err)
		}
	}

	return env, packer{
		run: env.run, key: key.Public(), root: root, host: "linux/amd64", info: buildInfo,
	}
}

func TestPackBuildsEveryPackageWithItsOwnRtly(t *testing.T) {
	t.Parallel()

	for pinned, extra := range map[string][]string{"v0.23.0": nil, "v0.24.0": {"win32-arm64"}} {
		t.Run(pinned, func(t *testing.T) {
			t.Parallel()
			packsEveryTarget(t, pinned, extra)
		})
	}
}

func packsEveryTarget(t *testing.T, pinned string, extra []string) {
	t.Helper()

	env, job := setup(t, pinned)

	err := job.vsix(t.Context())
	if err != nil {
		t.Fatal(err)
	}

	targets := slices.Concat(
		[]string{"linux-x64", "linux-arm64", "darwin-arm64", "win32-x64"}, extra)
	want := make([]string, 0, len(targets)+1)

	for _, target := range targets {
		want = append(want, "rattlery-"+target+"-0.1.0.vsix")
	}

	want = append(want, "rattlery-0.1.0.vsix")
	staged := slices.Concat(targets, []string{""})

	if !slices.Equal(env.packed, want) {
		t.Fatalf("packed %v", env.packed)
	}

	if !slices.Equal(env.staged, staged) {
		t.Fatalf("staged %q", env.staged)
	}

	if len(env.notices) != len(targets) ||
		!strings.Contains(env.notices[0], "example.com/dep v1.0.0: LICENSE") {
		t.Fatalf("notices in %d packages", len(env.notices))
	}

	sumsEveryFile(t, job, append(want, release.SublimeName, release.SPDXName))
}

func sumsEveryFile(t *testing.T, job packer, names []string) {
	t.Helper()

	for _, name := range names {
		err := os.WriteFile(filepath.Join(job.root, "dist", name), []byte(name), 0o600)
		if err != nil {
			t.Fatal(err)
		}
	}

	err := job.sums()
	if err != nil {
		t.Fatal(err)
	}

	sums, err := os.ReadFile(filepath.Join(job.root, "dist", release.SumsName))
	if err != nil {
		t.Fatal(err)
	}

	listed, err := core.ParseSums(sums)
	if err != nil || len(listed) != len(names) {
		t.Fatalf("sums %v %v", listed, err)
	}
}

func TestPackStopsBeforeAnyPackage(t *testing.T) {
	t.Parallel()

	for name, spoil := range map[string]func(*world, *packer){
		"an rtly without lsp":               func(env *world, _ *packer) { env.noLSP = true },
		"a host that cannot run the binary": func(_ *world, job *packer) { job.host = "windows/amd64" },
		"a changed archive": func(env *world, _ *packer) {
			env.assets["rtly_linux_amd64.tar.gz"] = []byte("x")
		},
		"a signature of another key": func(_ *world, job *packer) {
			_, other, err := hybrid.Generate()
			if err != nil {
				panic(err)
			}

			job.key = other.Public()
		},
		"a module without a licence":  func(env *world, _ *packer) { env.licence = "" },
		"an unknown licence":          func(env *world, _ *packer) { env.licence = "All rights reserved." },
		"other source than was built": func(env *world, _ *packer) { env.sum = "h1:other" },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			env, job := setup(t, "v0.19.0")
			spoil(env, &job)

			err := job.vsix(t.Context())
			if !errors.Is(err, release.ErrRefused) || len(env.packed) != 0 {
				t.Fatalf("%v, packed %v", err, env.packed)
			}
		})
	}
}
