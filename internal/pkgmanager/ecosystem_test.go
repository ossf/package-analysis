package pkgmanager

import (
	"testing"

	"github.com/ossf/package-analysis/pkg/api/pkgecosystem"
)

func TestPackageNameCaseNormalizationByEcosystem(t *testing.T) {
	tests := []struct {
		ecosystem pkgecosystem.Ecosystem
		name      string
		want      string
	}{
		{pkgecosystem.NPM, "JSONStream", "JSONStream"},
		{pkgecosystem.RubyGems, "RedCloth", "RedCloth"},
		{pkgecosystem.CratesIO, "SomeCrate", "SomeCrate"},
		{pkgecosystem.PyPI, "SomePackage", "somepackage"},
		{pkgecosystem.Packagist, "Vendor/Package", "vendor/package"},
	}

	for _, test := range tests {
		t.Run(string(test.ecosystem), func(t *testing.T) {
			manager := Manager(test.ecosystem)
			if got := manager.Package(test.name, "1.0.0").Name(); got != test.want {
				t.Errorf("Package().Name() = %q, want %q", got, test.want)
			}
			if got := manager.Local(test.name, "1.0.0", "/tmp/pkg").Name(); got != test.want {
				t.Errorf("Local().Name() = %q, want %q", got, test.want)
			}
		})
	}
}
