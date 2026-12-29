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

func world(t *testing.T, key hybrid.Signer, published *[]string) release.Runner {
	t.Helper()

	assets := map[string][]byte{}

	var sums strings.Builder

	for _, name := range append(release.Packages("0.1.0"), release.SPDXName) {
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
		case program == "npx":
			*published = append(*published, args[1]+" "+filepath.Base(args[len(args)-1]))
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

	err = publish(t.Context(), world(t, key, &published), other.Public(), t.TempDir(), "v0.1.0")
	if !errors.Is(err, release.ErrRefused) || len(published) != 0 {
		t.Fatalf("another key: %v, published %v", err, published)
	}

	err = publish(t.Context(), world(t, key, &published), key.Public(), t.TempDir(), "v0.1.0")
	if err != nil {
		t.Fatal(err)
	}

	if len(published) != 10 || published[0] != "vsce rattlery-0.1.0.vsix" ||
		published[1] != "ovsx rattlery-0.1.0.vsix" {
		t.Fatalf("published %v", published)
	}
}
