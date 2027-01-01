// Command store publishes the files of a signed, published release to the two stores.
//
//	store vX.Y.Z microsoft|openvsx
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"slices"

	"github.com/rattlery/core/hybrid"
	"github.com/rattlery/editors/scripts/internal/release"
)

var errUsage = errors.New("usage: store vX.Y.Z microsoft|openvsx, from the repository root")

// upload sends the packages of a release to one store.
type upload func(ctx context.Context, run release.Runner, tools, dir string, names []string) error

func main() {
	log.SetFlags(0)

	err := start(context.Background(), os.Args[1:])
	if err != nil {
		log.Fatal(err)
	}
}

func start(ctx context.Context, args []string) error {
	stores := map[string]upload{"microsoft": microsoft, "openvsx": openVSX}
	if len(args) != 2 || stores[args[1]] == nil {
		return errUsage
	}

	key, err := release.RootKey()
	if err != nil {
		return fmt.Errorf("store: %w", err)
	}

	root, err := os.Getwd()
	if err != nil {
		return fmt.Errorf("store: %w", err)
	}

	pinned, err := release.Pin(root)
	if err != nil {
		return fmt.Errorf("store: %w", err)
	}

	return publish(
		ctx,
		release.Run,
		key,
		filepath.Join(root, "vscode"),
		pinned,
		args[0],
		stores[args[1]],
	)
}

func publish(
	ctx context.Context,
	run release.Runner,
	key hybrid.PublicKey,
	tools, pinned, tag string,
	send upload,
) error {
	err := release.CheckTag(tag)
	if err != nil {
		return fmt.Errorf("store: %w", err)
	}

	dir, err := os.MkdirTemp("", "editors-store-*")
	if err != nil {
		return fmt.Errorf("temp folder: %w", err)
	}

	defer func() { _ = os.RemoveAll(dir) }() //nolint:errcheck // only downloads are in it

	packages := release.Packages(tag[1:], pinned)
	// The plain package carries no rtly, so it goes last: a stop half way leaves no user with it alone.
	ordered := append(slices.Clone(packages[1:]), packages[0])
	files := append([]string{release.SPDXName}, packages...)
	wanted := append([]string{release.SumsName, release.SigName}, files...)

	err = release.Download(ctx, run, release.EditorsRepo, tag, dir, wanted)
	if err != nil {
		return fmt.Errorf("store: %w", err)
	}

	err = release.Verify(ctx, run, key, release.Editors, tag, dir, files)
	if err != nil {
		return fmt.Errorf("store: %w", err)
	}

	return send(ctx, run, tools, dir, ordered)
}

func microsoft(ctx context.Context, run release.Runner, tools, dir string, names []string) error {
	for _, name := range names {
		_, err := run(ctx, tools, "npx", "--no-install", "vsce", "publish", "--oidc",
			"--skip-duplicate", "--packagePath", filepath.Join(dir, name))
		if err != nil {
			return fmt.Errorf("publish %s to the Visual Studio Marketplace: %w", name, err)
		}
	}

	return nil
}

func openVSX(ctx context.Context, run release.Runner, tools, dir string, names []string) error {
	extension, err := extensionID(tools)
	if err != nil {
		return err
	}

	// Trusted publishing cannot create an extension, so ask before the first upload.
	_, err = run(ctx, tools, "npx", "--no-install", "ovsx", "get", extension, "--metadata")
	if err != nil {
		return fmt.Errorf(
			"OPEN VSX SKIPPED, nothing was uploaded there: it has no %s or did not answer. "+
				"Publish this release's packages once with an access token, register the trusted publisher "+
				"and run this job again: %w",
			extension,
			err,
		)
	}

	for _, name := range names {
		_, err = run(ctx, tools, "npx", "--no-install", "ovsx", "publish", "--trusted-publishing",
			"--skip-duplicate", filepath.Join(dir, name))
		if err != nil {
			return fmt.Errorf("publish %s to Open VSX: %w", name, err)
		}
	}

	return nil
}

func extensionID(tools string) (string, error) {
	raw, err := release.Read(tools, "package.json")
	if err != nil {
		return "", fmt.Errorf("extension id: %w", err)
	}

	var manifest struct {
		Publisher string `json:"publisher"`
		Name      string `json:"name"`
	}

	err = json.Unmarshal(raw, &manifest)
	if err != nil {
		return "", fmt.Errorf("extension id: %w", err)
	}

	return manifest.Publisher + "." + manifest.Name, nil
}
