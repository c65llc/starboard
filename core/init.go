// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package core

import (
	"fmt"

	"github.com/c65llc/starboard/internal/project"
	"github.com/c65llc/starboard/internal/scaffold"
)

// ErrInitPlatform means Init received an invalid platform name. Test with errors.Is.
var ErrInitPlatform = scaffold.ErrPlatformName

// Init returns the canonical starter files that starboard init would create for
// platforms, without touching a filesystem. An empty selection creates the CLI's
// platform-free starter; repeated names occur once. The input is not modified and
// each result owns its map. Invalid names return no files and wrap ErrInitPlatform.
// The caller must select a safe destination and refuse existing files before
// writing this plan. Example: files, err := core.Init([]string{"web", "ios"}).
func Init(platforms []string) (Files, error) {
	memory := project.MemFS{}
	if _, err := scaffold.Init(memory, scaffold.Options{Platforms: platforms}); err != nil {
		return nil, fmt.Errorf("could not create project: %w; choose valid platform names and retry", err)
	}
	files := make(Files, len(memory))
	for name, data := range memory {
		files[name] = string(data)
	}
	return files, nil
}
