package release

import (
	"strings"

	"golang.org/x/mod/semver"
)

// Target is one of the packages that carry rtly.
type Target struct {
	// Name is the store's name for the platform.
	Name string
	// Archive is the rtly release asset the binary comes from.
	Archive string
	// Binary is the program's name inside the archive and the package.
	Binary string
}

// Targets are the packages of an editors release that carries this rtly.
func Targets(rtly string) []Target {
	targets := []Target{
		{Name: "linux-x64", Archive: "rtly_linux_amd64.tar.gz", Binary: rtlyName},
		{Name: "linux-arm64", Archive: "rtly_linux_arm64.tar.gz", Binary: rtlyName},
		{Name: "darwin-arm64", Archive: "rtly_darwin_arm64.tar.gz", Binary: rtlyName},
		{Name: "win32-x64", Archive: "rtly_windows_amd64.zip", Binary: "rtly.exe"},
	}

	if semver.Compare(rtly, firstWindowsARM) >= 0 {
		targets = append(targets,
			Target{Name: "win32-arm64", Archive: "rtly_windows_arm64.zip", Binary: "rtly.exe"})
	}

	return targets
}

// Pin is the tag of the rtly that the repository in root bundles.
func Pin(root string) (string, error) {
	pinned, err := Read(root, "rtly.version")
	if err != nil {
		return "", err
	}

	return strings.TrimSpace(string(pinned)), nil
}

const (
	rtlyName = "rtly"
	// The first rtly release with a program for Windows on ARM64.
	firstWindowsARM = "v0.24.0"
)

const (
	SPDXName    = "editors.spdx.json"
	SublimeName = "Rattlery.sublime-package"
)

// VSIXName is the file of the package for a target, or of the plain package when target is empty.
func VSIXName(version, target string) string {
	if target == "" {
		return "rattlery-" + version + ".vsix"
	}

	return "rattlery-" + target + "-" + version + ".vsix"
}

// Packages are the packages of one version with this rtly inside, the plain one first.
func Packages(version, rtly string) []string {
	targets := Targets(rtly)
	names := make([]string, 0, len(targets)+1)

	names = append(names, VSIXName(version, ""))

	for _, target := range targets {
		names = append(names, VSIXName(version, target.Name))
	}

	return names
}
