package main

import (
	"context"
	"log"
	"os"
	"regexp"
	"strings"

	"github.com/rattlery/editors/scripts/internal/release"
)

// JSON web tokens, authorisation headers and the credential of a token exchange.
var tokens = regexp.MustCompile(
	`eyJ[\w-]+\.[\w-]+\.[\w-]*|(?i:bearer|federatedtoken|basic|oauth) +[\w.~+/=-]{16,}|"credential" *: *"[^"]*"`,
)

// shown prints everything a store tool says, also when it fails: vsce writes its errors to stdout.
func shown(run release.Runner) release.Runner {
	return func(ctx context.Context, dir, program string, args ...string) ([]byte, error) {
		said, err := run(ctx, dir, program, args...)
		if program == "npx" && len(said) > 0 {
			log.Print(masked(string(said)))
		}

		return said, err
	}
}

func masked(text string) string {
	for _, name := range []string{"GH_TOKEN", "ACTIONS_ID_TOKEN_REQUEST_TOKEN", "ACTIONS_RUNTIME_TOKEN"} {
		if value := os.Getenv(name); value != "" {
			text = strings.ReplaceAll(text, value, "***")
		}
	}

	return tokens.ReplaceAllString(text, "***")
}
