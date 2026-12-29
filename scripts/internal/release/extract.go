package release

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"errors"
	"fmt"
	"io"
	"strings"
)

const maxBinary = 256 << 20

// Extract returns the named file from the top of a tar.gz or zip archive.
func Extract(archive string, data []byte, name string) ([]byte, error) {
	if strings.HasSuffix(archive, ".zip") {
		return fromZip(archive, data, name)
	}

	return fromTar(archive, data, name)
}

func fromZip(archive string, data []byte, name string) ([]byte, error) {
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", archive, err)
	}

	file, err := reader.Open(name)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", archive, err)
	}

	return bounded(archive, file)
}

func fromTar(archive string, data []byte, name string) ([]byte, error) {
	unzipped, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", archive, err)
	}

	reader := tar.NewReader(unzipped)

	for {
		header, err := reader.Next()
		if errors.Is(err, io.EOF) {
			return nil, fmt.Errorf("%w: %s has no %s", ErrRefused, archive, name)
		}

		if err != nil {
			return nil, fmt.Errorf("%s: %w", archive, err)
		}

		if header.Name == name && header.Typeflag == tar.TypeReg {
			return bounded(archive, reader)
		}
	}
}

func bounded(archive string, from io.Reader) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(from, maxBinary+1))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", archive, err)
	}

	if len(data) > maxBinary {
		return nil, fmt.Errorf("%w: the program in %s is too large", ErrRefused, archive)
	}

	return data, nil
}
