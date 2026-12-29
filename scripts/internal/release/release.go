// Package release takes rtly from its signed releases and checks the releases of the editor packages.
package release

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"

	"github.com/rattlery/core/hybrid"
	core "github.com/rattlery/core/release"
)

const (
	RtlyRepo    = "rattlery/rtly"
	EditorsRepo = "rattlery/editors"
	SumsName    = "checksums.txt"
	SigName     = SumsName + ".sig"
)

var (
	ErrRefused = errors.New("refused")

	//go:embed root.pub
	rootText []byte

	tagForm = regexp.MustCompile(`^v\d+\.\d+\.\d+$`)
)

// Runner runs a program and returns what it printed.
type Runner func(ctx context.Context, dir, program string, args ...string) ([]byte, error)

func Run(ctx context.Context, dir, program string, args ...string) ([]byte, error) {
	//nolint:gosec // only gh, npx and the checked rtly are passed in
	cmd := exec.CommandContext(ctx, program, args...)
	cmd.Dir = dir
	cmd.Stderr = os.Stderr

	out, err := cmd.Output()
	if err != nil {
		return out, fmt.Errorf("%s: %w", program, err)
	}

	return out, nil
}

func RootKey() (hybrid.PublicKey, error) {
	var key hybrid.PublicKey

	err := key.UnmarshalText(bytes.TrimSpace(rootText))
	if err != nil {
		return key, fmt.Errorf("root key: %w", err)
	}

	return key, nil
}

// Read reads a file that lies in dir.
func Read(dir, name string) ([]byte, error) {
	data, err := fs.ReadFile(os.DirFS(dir), name)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", name, err)
	}

	return data, nil
}

func CheckTag(tag string) error {
	if !tagForm.MatchString(tag) {
		return fmt.Errorf("%w: %q is not a vX.Y.Z tag", ErrRefused, tag)
	}

	return nil
}

// Download fetches the named assets of a published release. A draft is refused.
func Download(ctx context.Context, run Runner, repo, tag, dir string, names []string) error {
	err := CheckTag(tag)
	if err != nil {
		return err
	}

	said, err := run(ctx, "", "gh", "release", "view", tag, "--repo", repo, "--json", "isDraft")
	if err != nil {
		return fmt.Errorf("release %s of %s: %w", tag, repo, err)
	}

	var view struct {
		IsDraft *bool `json:"isDraft"`
	}

	err = json.Unmarshal(said, &view)
	if err != nil {
		return fmt.Errorf("release %s of %s: %w", tag, repo, err)
	}

	if view.IsDraft == nil || *view.IsDraft {
		return fmt.Errorf("%w: %s of %s is not published", ErrRefused, tag, repo)
	}

	args := []string{"release", "download", tag, "--repo", repo, "--dir", dir}
	for _, name := range names {
		args = append(args, "--pattern", name)
	}

	_, err = run(ctx, "", "gh", args...)
	if err != nil {
		return fmt.Errorf("download %s of %s: %w", tag, repo, err)
	}

	return nil
}

// Product names whose signature a release carries.
type Product int

const (
	Rtly Product = iota
	Editors
)

func (p Product) repo() string {
	if p == Rtly {
		return RtlyRepo
	}

	return EditorsRepo
}

func (p Product) signed(
	key hybrid.PublicKey,
	tag string,
	checksums, envelope []byte,
) (core.Sums, error) {
	product := core.Editors
	if p == Rtly {
		product = core.Rtly
	}

	sums, err := product.Verify([]hybrid.PublicKey{key}, tag, checksums, envelope)
	if err != nil {
		return nil, fmt.Errorf("%w", err)
	}

	return sums, nil
}

// Verify checks the downloaded files in dir: the root signature on checksums.txt, the hash of every named file,
// and the GitHub attestation of each of them. Any mismatch stops.
func Verify(
	ctx context.Context,
	run Runner,
	key hybrid.PublicKey,
	product Product,
	tag, dir string,
	names []string,
) error {
	checksums, err := Read(dir, SumsName)
	if err != nil {
		return err
	}

	envelope, err := Read(dir, SigName)
	if err != nil {
		return err
	}

	sums, err := product.signed(key, tag, checksums, envelope)
	if err != nil {
		return fmt.Errorf("%w: %s of %s: %w", ErrRefused, SumsName, tag, err)
	}

	for _, name := range names {
		data, readErr := Read(dir, name)
		if readErr != nil {
			return readErr
		}

		err = sums.Check(name, data)
		if err != nil {
			return fmt.Errorf("%w: %w", ErrRefused, err)
		}
	}

	repo := product.repo()

	for _, name := range append([]string{SumsName}, names...) {
		_, err = run(ctx, "", "gh", "attestation", "verify", filepath.Join(dir, name),
			"--repo", repo,
			"--signer-workflow", repo+"/.github/workflows/release.yml",
			"--source-ref", "refs/tags/"+tag,
			"--deny-self-hosted-runners")
		if err != nil {
			return fmt.Errorf("%w: %s has no attestation of %s: %w", ErrRefused, name, tag, err)
		}
	}

	return nil
}
