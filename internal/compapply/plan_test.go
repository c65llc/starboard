// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compapply_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compapply"
	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

func planningFixture(t *testing.T) (*compapply.Transaction, project.MemFS, compsync.Change) {
	t.Helper()
	sources := map[string]string{"starboard.yaml": `version: 1
content: docs
areas: [plans]
formFactors:
  phone.large: {width: 20, height: 10}
`, "docs/screens.yaml": `# Keep the catalog note.
screens:
  plans.first:
    title: Plans
    area: plans
    presentation: root
    comp:
      # Keep this source note.
      phone.large:
        figma: "https://figma.com/design/KeyA/Title?node-id=1-2"
        file: design/first.png
        version: "1" # Keep the version note.
      tablet: design/legacy.png # Keep the legacy note.
    layout: []
`}
	files := project.MemFS{}
	for name, data := range sources {
		files[name] = []byte(data)
	}
	comp := compplan.Comp{Screen: "plans.first", FormFactor: "phone.large", URL: "https://figma.com/design/KeyA/Title?node-id=1-2", File: "design/first.png", Version: "1", Width: 20, Height: 10}
	transaction, err := compapply.Prepare(context.Background(), files, sources, []compplan.Comp{comp})
	if err != nil {
		t.Fatal(err)
	}
	return transaction, files, compsync.Change{Comp: comp, Version: "12345678901234567890", PNG: []byte("validated PNG from staging")}
}

func TestPlanShouldPreserveLiteralFormFactorKeysCommentsAndLegacyComps(t *testing.T) {
	transaction, files, change := planningFixture(t)
	original := string(files["docs/screens.yaml"])
	plan, err := transaction.Plan([]compsync.Change{change})
	if err != nil {
		t.Fatal(err)
	}
	if len(plan.PNGs) != 1 || !bytes.Equal(plan.PNGs[change.Comp.File], change.PNG) || len(plan.Sources) != 1 {
		t.Fatalf("plan=%v", plan)
	}
	source := plan.Sources["docs/screens.yaml"]
	for _, note := range []string{"Keep the catalog note.", "Keep this source note.", "Keep the version note.", "Keep the legacy note."} {
		if !strings.Contains(source, note) {
			t.Fatalf("lost %q in %s", note, source)
		}
	}
	parsed, diagnostics := registry.Parse([]byte(source))
	if len(diagnostics) != 0 {
		t.Fatalf("registry diagnostics=%v", diagnostics)
	}
	comp := parsed.Screens["plans.first"].Comp
	if comp.Figma["phone.large"].Version != change.Version || comp.Figma["phone.large"].URL != change.Comp.URL || comp.Per["tablet"] != "design/legacy.png" {
		t.Fatalf("comp=%v", comp)
	}
	if string(files["docs/screens.yaml"]) != original {
		t.Fatal("planning wrote registry")
	}
	change.PNG[0] = 'X'
	plan.PNGs[change.Comp.File][1] = 'Y'
	plan.Sources["docs/screens.yaml"] = "caller mutation"
	next, err := transaction.Plan([]compsync.Change{{Comp: change.Comp, Version: change.Version, PNG: []byte("validated PNG from staging")}})
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(next.PNGs[change.Comp.File], []byte("validated PNG from staging")) || next.Sources["docs/screens.yaml"] == "caller mutation" {
		t.Fatal("plan aliases caller or prior plan")
	}
}

func TestPlanShouldRejectChangedUnknownOrDuplicatedTargetsBeforeAnyWrite(t *testing.T) {
	transaction, files, change := planningFixture(t)
	original := string(files["docs/screens.yaml"])
	for _, alter := range []func(*compsync.Change){func(c *compsync.Change) { c.Comp.Screen = "plans.unknown" }, func(c *compsync.Change) { c.Comp.URL = "https://figma.com/design/Other/Frame?node-id=1-2" }, func(c *compsync.Change) { c.Comp.File = "other.png" }, func(c *compsync.Change) { c.Version = " " }, func(c *compsync.Change) { c.PNG = nil }} {
		changed := change
		alter(&changed)
		_, err := transaction.Plan([]compsync.Change{changed})
		var planning *compapply.PlanError
		if !errors.As(err, &planning) || !strings.Contains(err.Error(), "retry") {
			t.Fatalf("invalid change=%v", err)
		}
	}
	if _, err := transaction.Plan([]compsync.Change{change, change}); err == nil {
		t.Fatal("duplicate changes accepted")
	}
	if string(files["docs/screens.yaml"]) != original {
		t.Fatal("invalid planning wrote registry")
	}
}

func TestPlanShouldRejectANonStringCapturedVersion(t *testing.T) {
	_, files, change := planningFixture(t)
	files["docs/screens.yaml"] = []byte(strings.Replace(string(files["docs/screens.yaml"]), `version: "1"`, "version: 123", 1))
	change.Comp.Version = ""
	sources := map[string]string{}
	for name, data := range files {
		sources[name] = string(data)
	}
	transaction, err := compapply.Prepare(context.Background(), files, sources, []compplan.Comp{change.Comp})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := transaction.Plan([]compsync.Change{change}); err == nil {
		t.Fatal("invalid numeric source version silently overwritten")
	}
}

func reprepare(t *testing.T, files project.MemFS, comps []compplan.Comp) *compapply.Transaction {
	t.Helper()
	sources := map[string]string{}
	for name, data := range files {
		sources[name] = string(data)
	}
	transaction, err := compapply.Prepare(context.Background(), files, sources, comps)
	if err != nil {
		t.Fatal(err)
	}
	return transaction
}

func TestPlanShouldHandleAnUnpulledVersionAndEmptySelections(t *testing.T) {
	transaction, files, change := planningFixture(t)
	empty, err := transaction.Plan(nil)
	if err != nil || len(empty.PNGs) != 0 || len(empty.Sources) != 0 {
		t.Fatalf("empty=%v error=%v", empty, err)
	}
	files["docs/screens.yaml"] = []byte(strings.Replace(string(files["docs/screens.yaml"]), `        version: "1" # Keep the version note.`+"\n", "", 1))
	change.Comp.Version = ""
	transaction = reprepare(t, files, []compplan.Comp{change.Comp})
	planned, err := transaction.Plan([]compsync.Change{change})
	if err != nil {
		t.Fatal(err)
	}
	parsed, diagnostics := registry.Parse([]byte(planned.Sources["docs/screens.yaml"]))
	if len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["phone.large"].Version != change.Version {
		t.Fatalf("unpulled diagnostics=%v", diagnostics)
	}
}

func TestPlanShouldRejectInconsistentVersionsAndSharedImageBytes(t *testing.T) {
	_, files, first := planningFixture(t)
	second := first
	second.Comp.FormFactor = "tablet"
	second.Version = "different"
	transaction := reprepare(t, files, []compplan.Comp{first.Comp, second.Comp})
	if _, err := transaction.Plan([]compsync.Change{first, second}); err == nil || !strings.Contains(err.Error(), "inconsistent") {
		t.Fatalf("version mismatch=%v", err)
	}
	second.Version = first.Version
	second.PNG = []byte("conflicting bytes")
	if _, err := transaction.Plan([]compsync.Change{first, second}); err == nil || !strings.Contains(err.Error(), "conflicting") {
		t.Fatalf("PNG mismatch=%v", err)
	}
	second.PNG = bytes.Clone(first.PNG)
	files["docs/screens.yaml"] = []byte(strings.Replace(string(files["docs/screens.yaml"]), "tablet: design/legacy.png # Keep the legacy note.", `tablet: {figma: "https://figma.com/design/KeyA/Title?node-id=1-2", file: design/first.png, version: "1"}`, 1))
	transaction = reprepare(t, files, []compplan.Comp{first.Comp, second.Comp})
	plan, err := transaction.Plan([]compsync.Change{first, second})
	if err != nil || len(plan.PNGs) != 1 {
		t.Fatalf("shared image=%v error=%v", plan, err)
	}
	parsed, diagnostics := registry.Parse([]byte(plan.Sources["docs/screens.yaml"]))
	if len(diagnostics) != 0 || parsed.Screens["plans.first"].Comp.Figma["tablet"].Version != first.Version {
		t.Fatalf("shared target diagnostics=%v", diagnostics)
	}
}

func TestPlanShouldRejectInvalidCapturedSourcesAndPreserveCauses(t *testing.T) {
	for index, alter := range []func(project.MemFS){
		func(files project.MemFS) { files["starboard.yaml"] = []byte("[") },
		func(files project.MemFS) { files["docs/screens.yaml"] = []byte("[") },
		func(files project.MemFS) { files["docs/screens.yaml"] = nil },
		func(files project.MemFS) { files["docs/screens.yaml"] = []byte("screens: []\n") },
		func(files project.MemFS) {
			files["docs/screens.yaml"] = []byte(strings.Replace(string(files["docs/screens.yaml"]), "layout: []", "layout: &shared []\n    layouts: {phone.large: *shared}", 1))
		},
	} {
		_, files, change := planningFixture(t)
		alter(files)
		transaction := reprepare(t, files, []compplan.Comp{change.Comp})
		_, err := transaction.Plan([]compsync.Change{change})
		var planning *compapply.PlanError
		if !errors.As(err, &planning) || !strings.Contains(err.Error(), "retry") {
			t.Fatalf("invalid source=%v", err)
		}
		hasCause := errors.Unwrap(err) != nil
		if hasCause != (index == 0 || index == 1 || index == 4) {
			t.Fatalf("original cause retained = %v for case %d: %v", hasCause, index, err)
		}
		if fmt.Sprintf("%#v", err) != err.Error() {
			t.Fatal("debug formatting expanded captured internals")
		}
	}
	for _, transaction := range []*compapply.Transaction{nil, {}} {
		if _, err := transaction.Plan(nil); err == nil {
			t.Fatal("unprepared transaction planned")
		}
	}
}
