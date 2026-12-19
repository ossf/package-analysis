// Copyright 2024 OpenSSF Scorecard Authors
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

package pkgmanager

import (
	"testing"

	"github.com/ossf/package-analysis/pkg/api/pkgecosystem"
)

func TestPkgNameUsesEcosystemCaseFolding(t *testing.T) {
	t.Parallel()
	tests := []struct {
		ecosystem pkgecosystem.Ecosystem
		name      string
		want      string
	}{
		{ecosystem: pkgecosystem.NPM, name: "JSONStream", want: "JSONStream"},
		{ecosystem: pkgecosystem.RubyGems, name: "RedCloth", want: "RedCloth"},
		{ecosystem: pkgecosystem.CratesIO, name: "Serde", want: "Serde"},
		{ecosystem: pkgecosystem.PyPI, name: "Django", want: "django"},
		{ecosystem: pkgecosystem.Packagist, name: "Monolog", want: "monolog"},
	}
	for _, tt := range tests {
		got := Manager(tt.ecosystem).Package(tt.name, "1.0.0").Name()
		if got != tt.want {
			t.Errorf("%s: Package(%q).Name() = %q, want %q", tt.ecosystem, tt.name, got, tt.want)
		}
	}
}
