package pkgmanager

import (
	"bytes"
	"io"
	"net/http"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func stubCratesResponse(t *testing.T, statusCode int, body string) {
	t.Helper()
	orig := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = orig })
	http.DefaultTransport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{
			StatusCode: statusCode,
			Body:       io.NopCloser(bytes.NewBufferString(body)),
			Header:     make(http.Header),
		}, nil
	})
}

func TestGetCratesLatestNotFound(t *testing.T) {
	stubCratesResponse(t, http.StatusNotFound, `{"errors":[{"detail":"Not Found"}]}`)

	if _, err := getCratesLatest("nonexistent-crate"); err == nil {
		t.Fatal("getCratesLatest() did not return an error for a missing crate")
	}
}

func TestGetCratesLatestNoVersions(t *testing.T) {
	stubCratesResponse(t, http.StatusOK, `{"versions":[]}`)

	if _, err := getCratesLatest("empty-crate"); err == nil {
		t.Fatal("getCratesLatest() did not return an error for a crate without versions")
	}
}

func TestGetCratesLatestValidVersion(t *testing.T) {
	stubCratesResponse(t, http.StatusOK, `{"versions":[{"num":"1.2.3"}]}`)

	version, err := getCratesLatest("valid-crate")
	if err != nil {
		t.Fatalf("getCratesLatest() returned an error: %v", err)
	}
	if version != "1.2.3" {
		t.Fatalf("getCratesLatest() = %q, want %q", version, "1.2.3")
	}
}
