package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/rattlery/editors/scripts/internal/release"
)

// The Marketplace refuses an upload while it verifies an earlier package, and vsce then says it is already
// published. Verifying takes about 8 minutes, so each package gets this many uploads a pause apart.
const (
	tries = 15
	pause = time.Minute
)

const galleryURL = "https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery"

var (
	errMissing  = errors.New("missing from the Visual Studio Marketplace")
	errHeld     = errors.New("held back, since a package with rtly is missing")
	errUnlisted = errors.New("not listed")
)

type market struct {
	// listed has the file names of the packages that the gallery has verified.
	listed func(ctx context.Context, extension string) (map[string]bool, error)
	wait   func(ctx context.Context) error
}

// publish tries every package, one at a time, and names all that are missing at the end.
func (m market) publish(
	ctx context.Context, run release.Runner, tools, dir string, names []string,
) error {
	extension, err := extensionID(tools)
	if err != nil {
		return err
	}

	var missing []error

	for i, name := range names {
		// The plain package is the last one and never gets ahead of one with rtly.
		hold := i == len(names)-1 && len(missing) > 0

		err = m.send(ctx, run, tools, extension, filepath.Join(dir, name), hold)
		if err != nil {
			missing = append(missing, fmt.Errorf("%s: %w", name, err))
		}
	}

	if len(missing) > 0 {
		return fmt.Errorf("%w:\n%w", errMissing, errors.Join(missing...))
	}

	return nil
}

// send uploads a package until the gallery has it, and not at all if it is there or held back.
func (m market) send(
	ctx context.Context, run release.Runner, tools, extension, file string, hold bool,
) error {
	name := filepath.Base(file)

	for try := 0; ; try++ {
		have, err := m.listed(ctx, extension)
		if err != nil {
			log.Print("could not ask the gallery: ", err)
		}

		switch {
		case have[name]:
			log.Println("in the Marketplace:", name) //nolint:gosec // our own file name

			return nil
		case hold:
			return errHeld
		case try == tries:
			return fmt.Errorf("%w after %d uploads", errUnlisted, tries)
		}

		_, err = run(ctx, tools, "npx", "--no-install", "vsce", "publish", "--oidc",
			"--skip-duplicate", "--packagePath", file)
		if err != nil {
			return err
		}

		err = m.wait(ctx)
		if err != nil {
			return err
		}
	}
}

func sleep(ctx context.Context) error {
	select {
	case <-ctx.Done():
		return fmt.Errorf("waiting: %w", ctx.Err())
	case <-time.After(pause):
		return nil
	}
}

func gallery(url string) func(context.Context, string) (map[string]bool, error) {
	return func(ctx context.Context, extension string) (map[string]bool, error) {
		// Filter type 7 is the extension's name, flag 1 asks for the versions.
		query := fmt.Sprintf(
			`{"filters":[{"criteria":[{"filterType":7,"value":%q}]}],"flags":1}`,
			extension,
		)

		ctx, cancel := context.WithTimeout(ctx, pause)
		defer cancel()

		request, err := http.NewRequestWithContext(
			ctx,
			http.MethodPost,
			url,
			bytes.NewBufferString(query),
		)
		if err != nil {
			return nil, fmt.Errorf("gallery: %w", err)
		}

		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("Accept", "application/json;api-version=7.2-preview.1")

		response, err := http.DefaultClient.Do(request)
		if err != nil {
			return nil, fmt.Errorf("gallery: %w", err)
		}

		defer func() { _ = response.Body.Close() }() //nolint:errcheck // read only

		if response.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("gallery: %w: %s", release.ErrRefused, response.Status)
		}

		return verified(json.NewDecoder(response.Body))
	}
}

type listedVersion struct {
	Version string `json:"version"`
	Target  string `json:"targetPlatform"`
	Flags   string `json:"flags"`
}

type listedExtension struct {
	Versions []listedVersion `json:"versions"`
}

type listing struct {
	Extensions []listedExtension `json:"extensions"`
}

type answered struct {
	Results []listing `json:"results"`
}

func verified(answer *json.Decoder) (map[string]bool, error) {
	var got answered

	err := answer.Decode(&got)
	if err != nil {
		return nil, fmt.Errorf("gallery: %w", err)
	}

	have := map[string]bool{}

	for _, result := range got.Results {
		for _, extension := range result.Extensions {
			for _, version := range extension.Versions {
				if strings.Contains(version.Flags, "validated") {
					have[release.VSIXName(version.Version, version.Target)] = true
				}
			}
		}
	}

	return have, nil
}
