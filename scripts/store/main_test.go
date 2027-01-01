package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rattlery/core/hybrid"
	core "github.com/rattlery/core/release"
	"github.com/rattlery/editors/scripts/internal/release"
)

const (
	npx    = "npx"
	pinned = "v0.24.0"
)

var errDown = errors.New("down")

func world(t *testing.T, key hybrid.Signer, published *[]string) release.Runner {
	t.Helper()

	assets := map[string][]byte{}

	var sums strings.Builder

	for _, name := range append(release.Packages("0.1.0", pinned), release.SPDXName) {
		assets[name] = []byte(name)
		sum := sha256.Sum256(assets[name])
		fmt.Fprintf(&sums, "%s  %s\n", hex.EncodeToString(sum[:]), name)
	}

	envelope, err := core.Editors.Sign(key, "v0.1.0", []byte(sums.String()))
	if err != nil {
		t.Fatal(err)
	}

	assets[release.SumsName] = []byte(sums.String())
	assets[release.SigName] = envelope

	return func(_ context.Context, _, program string, args ...string) ([]byte, error) {
		switch {
		case program == npx:
			record(published, args)
		case args[1] == "view":
			return []byte(`{"isDraft":false}`), nil
		case args[1] == "download":
			for name, data := range assets {
				//nolint:gosec // the folder is the one publish just made
				err := os.WriteFile(
					filepath.Join(args[slices.Index(args, "--dir")+1], name),
					data,
					0o600,
				)
				if err != nil {
					t.Fatal(err)
				}
			}
		default:
		}

		return nil, nil
	}
}

func record(published *[]string, args []string) {
	if args[2] != "get" {
		*published = append(*published, args[1]+" "+filepath.Base(args[len(args)-1]))
	}
}

func TestStorePublishesOnlyTheSignedFiles(t *testing.T) {
	t.Parallel()

	_, key, err := hybrid.Generate()
	if err != nil {
		t.Fatal(err)
	}

	_, other, err := hybrid.Generate()
	if err != nil {
		t.Fatal(err)
	}

	var published []string

	err = publish(
		t.Context(),
		world(t, key, &published),
		other.Public(),
		t.TempDir(),
		pinned,
		"v0.1.0",
		microsoft,
	)
	if !errors.Is(err, release.ErrRefused) || len(published) != 0 {
		t.Fatalf("another key: %v, published %v", err, published)
	}

	for _, send := range []upload{microsoft, openVSX} {
		run := world(t, key, &published)

		err = publish(t.Context(), run, key.Public(), tools(t), pinned, "v0.1.0", send)
		if err != nil {
			t.Fatal(err)
		}
	}

	want := append(uploads("vsce"), uploads("ovsx")...)
	if !slices.Equal(published, want) {
		t.Fatalf("published %v", published)
	}
}

func tools(t *testing.T) string {
	t.Helper()

	dir := t.TempDir()

	err := os.WriteFile(
		filepath.Join(dir, "package.json"),
		[]byte(`{"publisher":"rattlery","name":"rattlery"}`),
		0o600,
	)
	if err != nil {
		t.Fatal(err)
	}

	return dir
}

// uploads are the packages as a store gets them, the plain one last.
func uploads(store string) []string {
	packages := release.Packages("0.1.0", pinned)
	out := make([]string, 0, len(packages))

	for _, name := range append(packages[1:], packages[0]) {
		out = append(out, store+" "+name)
	}

	return out
}

func TestStoreStopsAtAFailedUpload(t *testing.T) {
	t.Parallel()

	_, key, err := hybrid.Generate()
	if err != nil {
		t.Fatal(err)
	}

	cases := map[string]struct {
		send upload
		fail string
		want []string
	}{
		"Open VSX has no such extension": {openVSX, "ovsx get", nil},
		"Open VSX stops half way": {
			openVSX, "ovsx publish rattlery-darwin-arm64", uploads("ovsx")[:2],
		},
		"Microsoft stops half way": {
			microsoft, "vsce publish rattlery-darwin-arm64", uploads("vsce")[:2],
		},
	}

	for name, one := range cases {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			var published []string

			inner := world(t, key, &published)
			run := func(ctx context.Context, dir, program string, args ...string) ([]byte, error) {
				if program == npx {
					call := args[1] + " " + args[2] + " " + filepath.Base(args[len(args)-1])
					if strings.HasPrefix(call, one.fail) {
						return nil, errDown
					}
				}

				return inner(ctx, dir, program, args...)
			}

			err := publish(t.Context(), run, key.Public(), tools(t), pinned, "v0.1.0", one.send)
			if !errors.Is(err, errDown) || !slices.Equal(published, one.want) {
				t.Fatalf("%v, published %v", err, published)
			}
		})
	}
}
