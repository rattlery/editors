package release_test

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/rattlery/core/hybrid"
	core "github.com/rattlery/core/release"
	"github.com/rattlery/editors/scripts/internal/release"
)

const (
	tag   = "v1.2.3"
	asset = "asset"
	rtly  = "rtly"
)

var errGH = errors.New("gh said no")

//nolint:ireturn // the library hands out only the interface
func signer(t *testing.T) hybrid.Signer {
	t.Helper()

	_, made, err := hybrid.Generate()
	if err != nil {
		t.Fatal(err)
	}

	return made
}

func files(t *testing.T, dir string, envelope func(sums []byte) []byte) {
	t.Helper()

	sum := sha256.Sum256([]byte("bytes"))
	sums := []byte(hex.EncodeToString(sum[:]) + "  asset\n")

	for name, data := range map[string][]byte{
		asset: []byte("bytes"), release.SumsName: sums, release.SigName: envelope(sums),
	} {
		err := os.WriteFile(filepath.Join(dir, name), data, 0o600)
		if err != nil {
			t.Fatal(err)
		}
	}
}

func editorsSig(t *testing.T, by hybrid.Signer, version string) func([]byte) []byte {
	t.Helper()

	return func(sums []byte) []byte {
		sealed, err := core.Editors.Sign(by, version, sums)
		if err != nil {
			t.Fatal(err)
		}

		return sealed
	}
}

func rtlySig(t *testing.T, by hybrid.Signer) func([]byte) []byte {
	t.Helper()

	return func(sums []byte) []byte {
		sealed, err := core.Sign(by, tag, sums)
		if err != nil {
			t.Fatal(err)
		}

		return sealed
	}
}

func attests(calls *[][]string, failure error) release.Runner {
	return func(_ context.Context, _, program string, args ...string) ([]byte, error) {
		*calls = append(*calls, append([]string{program}, args...))

		return nil, failure
	}
}

func TestRootKeyIsReadable(t *testing.T) {
	t.Parallel()

	_, err := release.RootKey()
	if err != nil {
		t.Fatal(err)
	}
}

func TestVerifyWantsSignatureHashAndAttestation(t *testing.T) {
	t.Parallel()

	key, other := signer(t), signer(t)

	//nolint:exhaustruct_v5 // a case names only what differs
	for name, want := range map[string]struct {
		envelope func([]byte) []byte
		failure  error
		product  release.Product
		change   bool
		good     bool
	}{
		rtly:                     {envelope: rtlySig(t, key), product: release.Rtly, good: true},
		"editors":                {envelope: editorsSig(t, key, tag), product: release.Editors, good: true},
		"another key":            {envelope: editorsSig(t, other, tag), product: release.Editors},
		"another version":        {envelope: editorsSig(t, key, "v1.2.4"), product: release.Editors},
		"rtly's as ours":         {envelope: rtlySig(t, key), product: release.Editors},
		"ours as rtly's":         {envelope: editorsSig(t, key, tag), product: release.Rtly},
		"a changed file":         {envelope: rtlySig(t, key), product: release.Rtly, change: true},
		"no attestation at all":  {envelope: rtlySig(t, key), product: release.Rtly, failure: errGH},
		"editors no attestation": {envelope: editorsSig(t, key, tag), product: release.Editors, failure: errGH},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()

			dir := t.TempDir()
			files(t, dir, want.envelope)

			if want.change {
				err := os.WriteFile(filepath.Join(dir, asset), []byte("other"), 0o600)
				if err != nil {
					t.Fatal(err)
				}
			}

			var calls [][]string

			err := release.Verify(
				t.Context(),
				attests(&calls, want.failure),
				key.Public(),
				want.product,
				tag,
				dir,
				[]string{asset},
			)
			if want.good != (err == nil) {
				t.Fatalf("verify: %v", err)
			}

			if err != nil && !errors.Is(err, release.ErrRefused) {
				t.Fatalf("not a refusal: %v", err)
			}

			if want.good && (len(calls) != 2 || !slices.Contains(calls[0], "refs/tags/"+tag)) {
				t.Fatalf("attestations: %v", calls)
			}
		})
	}
}

func TestDownloadRefusesADraft(t *testing.T) {
	t.Parallel()

	for said, good := range map[string]bool{`{"isDraft":false}`: true, `{"isDraft":true}`: false, `{}`: false} {
		var calls [][]string

		run := func(_ context.Context, _, _ string, args ...string) ([]byte, error) {
			calls = append(calls, args)

			return []byte(said), nil
		}

		err := release.Download(
			t.Context(),
			run,
			release.RtlyRepo,
			tag,
			t.TempDir(),
			[]string{asset},
		)
		if good != (err == nil) || good != (len(calls) == 2) {
			t.Fatalf("%s: %v after %v", said, err, calls)
		}
	}

	err := release.Download(t.Context(), nil, release.RtlyRepo, "latest", "", nil)
	if !errors.Is(err, release.ErrRefused) {
		t.Fatalf("a tag that is none: %v", err)
	}
}

func zipped(t *testing.T, name, text string) []byte {
	t.Helper()

	var out bytes.Buffer

	writer := zip.NewWriter(&out)

	entry, err := writer.Create(name)
	if err == nil {
		_, err = entry.Write([]byte(text))
	}

	err = errors.Join(err, writer.Close())
	if err != nil {
		t.Fatal(err)
	}

	return out.Bytes()
}

func tarred(t *testing.T, name, text string) []byte {
	t.Helper()

	var out bytes.Buffer

	compressor := gzip.NewWriter(&out)
	writer := tar.NewWriter(compressor)

	//nolint:exhaustruct_v5 // the other header fields are optional
	err := writer.WriteHeader(
		&tar.Header{Name: name, Typeflag: tar.TypeReg, Size: int64(len(text)), Mode: 0o755},
	)
	if err == nil {
		_, err = writer.Write([]byte(text))
	}

	err = errors.Join(err, writer.Close(), compressor.Close())
	if err != nil {
		t.Fatal(err)
	}

	return out.Bytes()
}

func TestExtractTakesTheProgramFromBothArchiveForms(t *testing.T) {
	t.Parallel()

	for _, want := range []struct {
		archive, name, want string
		data                []byte
	}{
		{archive: "a.zip", name: "rtly.exe", want: "windows", data: zipped(t, "rtly.exe", "windows")},
		{archive: "a.tar.gz", name: "rtly", want: "linux", data: tarred(t, rtly, "linux")},
	} {
		got, err := release.Extract(want.archive, want.data, want.name)
		if err != nil || string(got) != want.want {
			t.Fatalf("%s: %q %v", want.archive, got, err)
		}

		_, err = release.Extract(want.archive, want.data, "missing")
		if err == nil {
			t.Fatalf("%s: found a file that is not there", want.archive)
		}
	}
}
