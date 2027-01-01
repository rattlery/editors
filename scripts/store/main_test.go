package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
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
	// openStore is the program that uploads to Open VSX.
	openStore = "ovsx"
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
		fakeMarket(&published).publish,
	)
	if !errors.Is(err, release.ErrRefused) || len(published) != 0 {
		t.Fatalf("another key: %v, published %v", err, published)
	}

	for _, send := range []upload{fakeMarket(&published).publish, openVSX} {
		run := world(t, key, &published)

		err = publish(t.Context(), run, key.Public(), tools(t), pinned, "v0.1.0", send)
		if err != nil {
			t.Fatal(err)
		}
	}

	want := append(uploads("vsce"), uploads(openStore)...)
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

// fakeMarket has every package that vsce was asked to publish.
func fakeMarket(published *[]string) market {
	return market{
		listed: func(context.Context, string) (map[string]bool, error) {
			have := map[string]bool{}

			for _, call := range *published {
				name, ok := strings.CutPrefix(call, "vsce ")
				have[name] = ok
			}

			return have, nil
		},
		wait: func(context.Context) error { return nil },
	}
}

func TestStoreStopsAtAFailedUpload(t *testing.T) {
	t.Parallel()

	_, key, err := hybrid.Generate()
	if err != nil {
		t.Fatal(err)
	}

	cases := map[string]struct {
		store string
		fail  string
		want  []string
	}{
		"Open VSX has no such extension": {openStore, "ovsx get", nil},
		"Open VSX stops half way": {
			openStore, "ovsx publish rattlery-darwin-arm64", uploads(openStore)[:2],
		},
		"Microsoft stops half way": {
			"vsce", "vsce publish rattlery-darwin-arm64", slices.Delete(uploads("vsce")[:5], 2, 3),
		},
	}

	for name, one := range cases {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			var published []string

			send := map[string]upload{openStore: openVSX, "vsce": fakeMarket(&published).publish}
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

			err := publish(
				t.Context(),
				run,
				key.Public(),
				tools(t),
				pinned,
				"v0.1.0",
				send[one.store],
			)
			if !errors.Is(err, errDown) || !slices.Equal(published, one.want) {
				t.Fatalf("%v, published %v", err, published)
			}
		})
	}
}

// A store that is still verifying takes no upload, and vsce reports that as done.
func TestStoreWaitsAndTriesEveryPackage(t *testing.T) {
	t.Parallel()

	const (
		there, late, other, plain = "linux-x64.vsix", "win32-x64.vsix", "darwin-arm64.vsix", "plain.vsix"
	)

	names := []string{there, late, other, plain}

	for refusals, want := range map[int][]string{
		2:     {"vsce " + late, "vsce " + other, "vsce " + plain},
		tries: {"vsce " + other},
	} {
		// The first package is in the store already.
		taken := []string{"vsce " + there}
		asked := 0
		run := func(_ context.Context, _, _ string, args ...string) ([]byte, error) {
			file := filepath.Base(args[len(args)-1])
			if file == there {
				t.Error("uploaded what was there")
			}

			if file == late && asked < refusals {
				asked++

				return []byte("already published"), nil
			}

			record(&taken, args)

			return nil, nil
		}

		err := fakeMarket(&taken).publish(t.Context(), run, tools(t), "", names)
		if (refusals == tries) != errors.Is(err, errMissing) {
			t.Fatal(refusals, err)
		}

		if refusals == tries && (!errors.Is(err, errHeld) || !strings.Contains(err.Error(), late)) {
			t.Error("the missing ones are not named:", err)
		}

		if !slices.Equal(taken[1:], want) {
			t.Fatal(refusals, taken)
		}
	}
}

func TestStoreMasksTokens(t *testing.T) {
	t.Parallel()

	got := masked("::error::401 for Bearer abcdefghijklmnopqrstuvwxyz and eyJhbGc.eyJzdWI.c2ln")
	if got != "::error::401 for *** and ***" {
		t.Fatal(got)
	}
}

func TestGalleryCountsOnlyVerifiedPackages(t *testing.T) {
	t.Parallel()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, err := io.WriteString(w, `{"results":[{"extensions":[{"versions":[
			{"version":"0.1.0","targetPlatform":"linux-x64","flags":"validated"},
			{"version":"0.1.0","targetPlatform":"win32-x64","flags":"none"},
			{"version":"0.1.0","flags":"validated"}]}]}]}`)
		if err != nil {
			t.Error(err)
		}
	}))
	t.Cleanup(server.Close)

	got, err := gallery(server.URL)(t.Context(), "rattlery.rattlery")
	if err != nil {
		t.Fatal(err)
	}

	want := map[string]bool{"rattlery-linux-x64-0.1.0.vsix": true, "rattlery-0.1.0.vsix": true}
	if !maps.Equal(got, want) {
		t.Fatal(got)
	}
}
