package release

// Target is one of the packages that carry rtly.
type Target struct {
	// Name is the store's name for the platform.
	Name string
	// Archive is the rtly release asset the binary comes from.
	Archive string
	// Binary is the program's name inside the archive and the package.
	Binary string
}

func Targets() []Target {
	return []Target{
		{Name: "linux-x64", Archive: "rtly_linux_amd64.tar.gz", Binary: rtlyName},
		{Name: "linux-arm64", Archive: "rtly_linux_arm64.tar.gz", Binary: rtlyName},
		{Name: "darwin-arm64", Archive: "rtly_darwin_arm64.tar.gz", Binary: rtlyName},
		{Name: "win32-x64", Archive: "rtly_windows_amd64.zip", Binary: "rtly.exe"},
	}
}

const rtlyName = "rtly"

const SPDXName = "editors.spdx.json"

// VSIXName is the file of the package for a target, or of the plain package when target is empty.
func VSIXName(version, target string) string {
	if target == "" {
		return "rattlery-" + version + ".vsix"
	}

	return "rattlery-" + target + "-" + version + ".vsix"
}

// Packages are the five packages of one version.
func Packages(version string) []string {
	names := make([]string, 0, len(Targets())+1)

	names = append(names, VSIXName(version, ""))

	for _, target := range Targets() {
		names = append(names, VSIXName(version, target.Name))
	}

	return names
}
