// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package compapply

import (
	"bytes"
	"path"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/c65llc/starboard/core"
	"github.com/c65llc/starboard/internal/compplan"
	"github.com/c65llc/starboard/internal/compsync"
	"github.com/c65llc/starboard/internal/config"
	"github.com/c65llc/starboard/internal/registry"
)

// UpdatePlan owns independent PNG bytes and source-preserving registry edits.
// It performs no writes; callers must verify snapshots and commit PNGs first.
type UpdatePlan struct {
	PNGs    map[string][]byte
	Sources map[string]string
}

// PlanError reports rejected staged changes or registry planning with its cause.
type PlanError struct {
	detail string
	cause  error
}

// Error explains the rejected update and the next step without printing URLs.
func (e *PlanError) Error() string {
	message := "Comp update planning: " + e.detail
	if e.cause != nil {
		message += ": " + e.cause.Error()
	}
	return message + ". Reload the project and selected frames, then retry"
}

// Unwrap retains the original planning, YAML or core editing cause.
func (e *PlanError) Unwrap() error { return e.cause }

// Plan binds staged changes to captured targets, rejects inconsistent versions
// or shared output bytes, and prepares registry versions through core.Edit.
// Changes must contain validated PNGs from compsync.Service; this planner does
// not repeat image decoding. It owns copies of outputs and never accesses FS.
func (t *Transaction) Plan(changes []compsync.Change) (UpdatePlan, error) {
	plan := UpdatePlan{PNGs: map[string][]byte{}, Sources: map[string]string{}}
	if t == nil || t.sources == nil {
		return UpdatePlan{}, &PlanError{detail: "A prepared project snapshot is required"}
	}
	targets := map[[2]string]compplan.Comp{}
	for _, comp := range t.comps {
		targets[[2]string{comp.Screen, comp.FormFactor}] = comp
	}
	selected := make([]compplan.Comp, 0, len(changes))
	versions := map[[2]string]string{}
	for _, change := range changes {
		key := [2]string{change.Comp.Screen, change.Comp.FormFactor}
		captured, exists := targets[key]
		if !exists || captured != change.Comp || strings.TrimSpace(change.Version) == "" || len(change.PNG) == 0 {
			return UpdatePlan{}, &PlanError{detail: "A staged change does not match its captured target or has no version/PNG"}
		}
		if previous, exists := plan.PNGs[change.Comp.File]; exists && !bytes.Equal(previous, change.PNG) {
			return UpdatePlan{}, &PlanError{detail: "Shared comp output has conflicting staged PNG bytes"}
		}
		plan.PNGs[change.Comp.File] = bytes.Clone(change.PNG)
		selected = append(selected, change.Comp)
		versions[key] = change.Version
	}
	batches, err := compplan.BuildBatches(selected)
	if err != nil {
		return UpdatePlan{}, &PlanError{detail: "The staged target selection is invalid", cause: err}
	}
	for _, batch := range batches {
		version := ""
		for _, comp := range batch.Comps {
			current := versions[[2]string{comp.Screen, comp.FormFactor}]
			if version != "" && version != current {
				return UpdatePlan{}, &PlanError{detail: "One provider file has inconsistent staged versions"}
			}
			version = current
		}
	}
	if len(changes) == 0 {
		return plan, nil
	}
	cfg, _ := config.Parse([]byte(t.sources[config.FileName]))
	if cfg == nil {
		return UpdatePlan{}, &PlanError{detail: "The captured configuration is invalid", cause: core.ErrNotLoaded}
	}
	registryPath := path.Join(cfg.Content, registry.FileName)
	var document yaml.Node
	if err := yaml.Unmarshal([]byte(t.sources[registryPath]), &document); err != nil {
		return UpdatePlan{}, &PlanError{detail: "The captured registry cannot be decoded", cause: err}
	}
	if len(document.Content) != 1 {
		return UpdatePlan{}, &PlanError{detail: "The captured registry is empty"}
	}
	screens := mappingValue(document.Content[0], "screens")
	modified := map[string]*yaml.Node{}
	for _, change := range changes {
		comp := mappingValue(mappingValue(screens, change.Comp.Screen), "comp")
		source := mappingValue(comp, change.Comp.FormFactor)
		if source == nil || source.Kind != yaml.MappingNode || scalarValue(source, "figma") != change.Comp.URL || scalarValue(source, "file") != change.Comp.File || scalarValue(source, "version") != change.Comp.Version {
			return UpdatePlan{}, &PlanError{detail: "The staged source identity differs from the captured registry"}
		}
		version := mappingValue(source, "version")
		if version != nil && (version.Kind != yaml.ScalarNode || version.Tag != "!!str") {
			return UpdatePlan{}, &PlanError{detail: "The captured comp version must be a string"}
		}
		if version == nil {
			version = &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str"}
			source.Content = append(source.Content, &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: "version"}, version)
		}
		version.Kind = yaml.ScalarNode
		version.Tag = "!!str"
		version.Value = change.Version
		modified[change.Comp.Screen] = comp
	}
	ids := make([]string, 0, len(modified))
	for id := range modified {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	operations := make([]core.EditOp, 0, len(ids))
	for _, id := range ids {
		// Parsed YAML nodes and the added string scalar have supported node kinds;
		// no arbitrary Go value is passed to the encoder.
		encoded, _ := yaml.Marshal(modified[id])
		source := string(encoded)
		operations = append(operations, core.EditOp{Op: "set", Screen: id, Key: "comp", ValueSource: &source})
	}
	edited, err := core.Edit(core.Files(t.sources), operations)
	if err != nil {
		return UpdatePlan{}, &PlanError{detail: "The captured registry could not be edited", cause: err}
	}
	plan.Sources = edited.Files
	return plan, nil
}

func mappingValue(node *yaml.Node, key string) *yaml.Node {
	if node == nil || node.Kind != yaml.MappingNode {
		return nil
	}
	for index := 0; index+1 < len(node.Content); index += 2 {
		if node.Content[index].Value == key {
			return node.Content[index+1]
		}
	}
	return nil
}

func scalarValue(node *yaml.Node, key string) string {
	value := mappingValue(node, key)
	if value == nil || value.Kind != yaml.ScalarNode || value.Tag != "!!str" {
		return ""
	}
	return value.Value
}

// GoString keeps captured causes out of accidental debug expansion.
func (e PlanError) GoString() string { return (&e).Error() }
