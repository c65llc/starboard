// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package capture plans starboard capture: one screenshot per screen,
// platform and form factor where the screen is shipped, each at a known
// project-relative path, and checks afterwards which of them the project's
// capture command wrote. It runs nothing itself.
package capture

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"path"
	"slices"
	"strings"

	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/registry"
)

// PlanFile is the plan's name inside the capture directory.
const PlanFile = "plan.json"

// Shot is one screenshot the capture command is asked to write: the screen,
// where it runs, the viewport in points, and File, the project-relative
// PNG path to write. Label is the Gantry frame label it is recorded under
// when a pass is given.
type Shot struct {
	Screen       string `json:"screen"`
	Title        string `json:"title"`
	Presentation string `json:"presentation"`
	Platform     string `json:"platform"`
	FormFactor   string `json:"formFactor"`
	Width        int    `json:"width"`
	Height       int    `json:"height"`
	File         string `json:"file"`
	Label        string `json:"label,omitempty"`
}

// Plan is what the capture command reads from PlanFile.
type Plan struct {
	Version    int    `json:"version"`
	Dir        string `json:"dir"`
	Appearance string `json:"appearance"`
	Pass       string `json:"pass,omitempty"`
	Shots      []Shot `json:"shots"`
}

// Options choose what to plan. Screens limits the plan to those IDs and
// Platforms to those platforms (all when empty), so a project can capture
// each platform with its own tooling; Pass, when set, gives every shot a
// Gantry label.
type Options struct {
	Dir, Appearance, Pass string
	Screens, Platforms    []string
}

// UnknownPlatformError names a requested platform starboard.yaml does not
// configure, and lists the ones it does.
type UnknownPlatformError struct {
	Name       string
	Configured []string
}

func (e *UnknownPlatformError) Error() string {
	return fmt.Sprintf("unknown platform %s; %s configures %s", e.Name, config.FileName, strings.Join(e.Configured, ", "))
}

// UnknownScreenError names a requested screen the registry does not have.
type UnknownScreenError struct{ ID string }

func (e *UnknownScreenError) Error() string {
	return fmt.Sprintf("unknown screen %s", e.ID)
}

// Build plans a capture of p: for each screen (registry order), each of its
// platforms where it is shipped, and each form factor that platform
// configures.
func Build(p *project.Project, o Options) (Plan, error) {
	for _, id := range o.Screens {
		if _, ok := p.Registry.Screens[id]; !ok {
			return Plan{}, &UnknownScreenError{ID: id}
		}
	}
	for _, name := range o.Platforms {
		if _, ok := p.Config.Platforms[name]; !ok {
			return Plan{}, &UnknownPlatformError{Name: name, Configured: p.Config.PlatformOrder}
		}
	}
	plan := Plan{Version: 1, Dir: o.Dir, Appearance: o.Appearance, Pass: o.Pass, Shots: []Shot{}}
	for _, id := range p.Registry.Order {
		if len(o.Screens) > 0 && !slices.Contains(o.Screens, id) {
			continue
		}
		s := p.Registry.Screens[id]
		for _, pl := range platforms(p, s) {
			if len(o.Platforms) > 0 && !slices.Contains(o.Platforms, pl) {
				continue
			}
			if s.Status.For(pl) != registry.Shipped {
				continue
			}
			for _, ff := range p.Config.Platforms[pl].FormFactors {
				size, ok := p.Config.FormFactors[ff]
				if !ok {
					continue // unknown-form-factor reports it
				}
				if len(s.FormFactors) > 0 && !slices.Contains(s.FormFactors, ff) {
					continue // the screen is not drawn at this form factor
				}
				shot := Shot{
					Screen: id, Title: s.Title, Presentation: s.Presentation,
					Platform: pl, FormFactor: ff, Width: size.Width, Height: size.Height,
					File: path.Join(o.Dir, pl, id+"."+ff+".png"),
				}
				if o.Pass != "" {
					shot.Label = Label(o.Pass, pl, id, ff)
				}
				plan.Shots = append(plan.Shots, shot)
			}
		}
	}
	return plan, nil
}

// platforms is s's platforms that the project configures, in config order.
func platforms(p *project.Project, s *registry.Screen) []string {
	if len(s.Platforms) == 0 {
		return p.Config.PlatformOrder
	}
	return slices.DeleteFunc(slices.Clone(p.Config.PlatformOrder), func(pl string) bool {
		return !slices.Contains(s.Platforms, pl)
	})
}

// Label is the Gantry frame label of a capture: kebab-case, starting with
// the pass, such as 004-web-trip-timeline-web-wide.
func Label(pass, platform, screen, formFactor string) string {
	parts := []string{pass, platform, strings.ReplaceAll(screen, ".", "-"), formFactor}
	return strings.ToLower(strings.Join(parts, "-"))
}

// JSON is the plan as the capture command reads it.
func (pl Plan) JSON() []byte {
	data, _ := json.MarshalIndent(pl, "", "  ") //nolint:gosec // G117: Pass is a Gantry pass ID, not a secret; a Plan always marshals
	return append(data, '\n')
}

// pngMagic opens every PNG file.
var pngMagic = []byte("\x89PNG\r\n\x1a\n")

// Problem is a planned shot the command did not write as a PNG.
type Problem struct {
	Shot Shot
	Why  string
}

// Check returns each shot whose file is missing or is not a PNG, in plan
// order.
func Check(fsys fs.FS, plan Plan) []Problem {
	var out []Problem
	for _, s := range plan.Shots {
		if why := pngProblem(fsys, s.File); why != "" {
			out = append(out, Problem{s, why})
		}
	}
	return out
}

func pngProblem(fsys fs.FS, name string) string {
	f, err := fsys.Open(name)
	if errors.Is(err, fs.ErrNotExist) {
		return "was not written"
	}
	if err != nil {
		return fmt.Sprintf("cannot be read: %v", err)
	}
	defer func() { _ = f.Close() }()
	head := make([]byte, len(pngMagic))
	if _, err := io.ReadFull(f, head); err != nil || !bytes.Equal(head, pngMagic) {
		return "is not a PNG"
	}
	return ""
}
