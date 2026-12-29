// Command store publishes the files of a signed, published release to the two stores.
//
//	store vX.Y.Z
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"

	"github.com/rattlery/core/hybrid"
	"github.com/rattlery/editors/scripts/internal/release"
)

var errUsage = errors.New("usage: store vX.Y.Z, from the repository root")

func main() {
	log.SetFlags(0)

	err := start(context.Background(), os.Args[1:])
	if err != nil {
		log.Fatal(err)
	}
}

func start(ctx context.Context, args []string) error {
	if len(args) != 1 {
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

	return publish(ctx, release.Run, key, filepath.Join(root, "vscode"), args[0])
}

func publish(
	ctx context.Context,
	run release.Runner,
	key hybrid.PublicKey,
	tools, tag string,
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

	packages := release.Packages(tag[1:])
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

	for _, name := range packages {
		err = upload(ctx, run, tools, filepath.Join(dir, name))
		if err != nil {
			return fmt.Errorf("publish %s %w", name, err)
		}
	}

	return nil
}

func upload(ctx context.Context, run release.Runner, tools, path string) error {
	_, err := run(
		ctx,
		tools,
		"npx",
		"--no-install",
		"vsce",
		"publish",
		"--oidc",
		"--skip-duplicate",
		"--packagePath",
		path,
	)
	if err != nil {
		return fmt.Errorf("to the Visual Studio Marketplace: %w", err)
	}

	_, err = run(
		ctx,
		tools,
		"npx",
		"--no-install",
		"ovsx",
		"publish",
		"--trusted-publishing",
		"--skip-duplicate",
		path,
	)
	if err != nil {
		return fmt.Errorf("to Open VSX: %w", err)
	}

	return nil
}
