// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compsync_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
)

type fakeVersions func(context.Context, string) (string, error)

func (f fakeVersions) Version(ctx context.Context, address string) (string, error) {
	return f(ctx, address)
}
func selected() []compplan.Comp {
	first := compplan.Comp{Screen: "plans.home", FormFactor: "phone", URL: "https://figma.com/design/KeyA/X?node-id=1-2", File: "docs/comps/home.png", Width: 200, Height: 100, Version: "v2"}
	second := first
	second.Screen = "plans.other"
	second.File = "docs/comps/other.png"
	return []compplan.Comp{first, second}
}

func TestCheckReadsEachFileVersionOnlyAndReportsUnpulled(t *testing.T) {
	calls := 0
	service := compsync.Service{Versions: fakeVersions(func(context.Context, string) (string, error) { calls++; return "v2", nil })}
	comps := selected()
	comps[0].Version = ""
	comps[1].Version = "old"
	findings, err := service.Check(context.Background(), comps)
	if err != nil || calls != 1 || len(findings) != 2 || findings[0].CurrentVersion != "v2" {
		t.Fatalf("findings=%+v calls=%d error=%v", findings, calls, err)
	}
	findings, err = service.Check(context.Background(), selected())
	if err != nil || len(findings) != 0 {
		t.Fatalf("current findings=%+v error=%v", findings, err)
	}
	calls = 0
	comps[1].URL = "https://figma.com/design/KeyB/X?node-id=1-2"
	if _, err := service.Check(context.Background(), comps); err != nil || calls != 2 {
		t.Fatalf("two-file calls=%d error=%v", calls, err)
	}
}

func TestCheckRefusesInvalidPreflightBeforeProviders(t *testing.T) {
	service := compsync.Service{Versions: fakeVersions(func(context.Context, string) (string, error) { t.Fatal("metadata before preflight"); return "", nil })}
	comps := selected()
	comps[1].File = "../unsafe.png"
	if _, err := service.Check(context.Background(), comps); err == nil {
		t.Fatal("invalid check accepted")
	}
	if _, err := service.Check(context.Background(), nil); err != nil {
		t.Fatal(err)
	}
	var missingContext context.Context
	if _, err := service.Check(missingContext, selected()); err == nil {
		t.Fatal("missing context accepted")
	}
	if _, err := (compsync.Service{}).Check(context.Background(), selected()); err == nil {
		t.Fatal("missing provider accepted")
	}
}

func TestCheckRetainsMetadataFailuresAndRejectsEmptyVersions(t *testing.T) {
	original := errors.New("metadata unavailable")
	for _, test := range []struct {
		version string
		cause   error
	}{{cause: original}, {version: " \n"}} {
		service := compsync.Service{Versions: fakeVersions(func(context.Context, string) (string, error) { return test.version, test.cause })}
		_, err := service.Check(context.Background(), selected())
		var operation *compsync.OperationError
		if !errors.As(err, &operation) || !strings.Contains(err.Error(), "retry") {
			t.Fatalf("error=%v", err)
		}
		if test.cause != nil && !errors.Is(err, original) {
			t.Fatal("original metadata cause lost")
		}
	}
}
