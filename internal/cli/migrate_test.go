// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package cli

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	oldFlow = "---\nid: old\ntitle: Old\nstatus: shipped\nentry: home.main\n---\n\n" +
		"```mermaid\nflowchart TD\n  a[\"@home.main\"] --> b[Done]\n```\n\n## Steps\n\n1. Open @home.main.\n"
	convertedFlow = "---\nid: old\ntitle: Old\nstatus: shipped\nentry: home.main\n---\n\n---\n\n" +
		"```starboard-flow\n@home.main\n  -> \"Done\"\n```\n\n---\n\n1. Open @home.main.\n"
)

func flowProject(t *testing.T, flows map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	write(t, dir, map[string]string{
		"starboard.yaml":          "version: 1\nareas: [home]\n",
		"docs/flows/screens.yaml": "screens:\n  home.main:\n    title: Home\n    area: home\n    presentation: root\n",
	})
	write(t, dir, flows)
	return dir
}

// TestMigrateFlows: --check lists the flows and changes nothing; without it
// each is rewritten once, and a second run has nothing to do.
func TestMigrateFlows(t *testing.T) {
	const name = "docs/flows/flows/old.md"
	dir := flowProject(t, map[string]string{name: oldFlow})

	code, out, errOut := run("--dir", dir, "migrate", "flows", "--check")
	assert.Equal(t, ExitFindings, code)
	assert.Equal(t, name+"\n", out)
	assert.Empty(t, errOut)
	assert.Equal(t, oldFlow, read(t, dir, name), "--check writes nothing")

	code, out, errOut = run("--dir", dir, "migrate", "flows")
	assert.Equal(t, ExitOK, code)
	assert.Equal(t, name+"\n", out)
	assert.Empty(t, errOut)
	assert.Equal(t, convertedFlow, read(t, dir, name))

	code, out, _ = run("--dir", dir, "migrate", "flows")
	assert.Equal(t, ExitOK, code)
	assert.Empty(t, out)
}

// TestMigrateFlowsCannotConvert: a flow whose diagram is no flowchart is
// reported and left alone, and the others are still rewritten.
func TestMigrateFlowsCannotConvert(t *testing.T) {
	const name = "docs/flows/flows/chart.md"
	chart := strings.Replace(strings.Replace(oldFlow, "id: old", "id: chart", 1), "flowchart TD", "sequenceDiagram", 1)
	dir := flowProject(t, map[string]string{name: chart, "docs/flows/flows/old.md": oldFlow})
	code, out, errOut := run("--dir", dir, "migrate", "flows")
	assert.Equal(t, ExitFindings, code)
	assert.Equal(t, "docs/flows/flows/old.md\n", out)
	assert.Contains(t, errOut, "cannot convert "+name+": ")
	assert.Equal(t, chart, read(t, dir, name))
}

func TestMigrateFlowsRefusals(t *testing.T) {
	code, _, errOut := run("migrate", "flows", "extra")
	assert.Equal(t, ExitUsage, code)
	assert.Contains(t, errOut, "takes no arguments")

	code, _, errOut = run("--dir", t.TempDir(), "migrate", "flows")
	assert.NotEqual(t, ExitOK, code)
	assert.NotEmpty(t, errOut, "no project")

	dir := flowProject(t, nil)
	write(t, dir, map[string]string{"starboard.yaml": "version: [1\n"})
	code, _, errOut = run("--dir", dir, "migrate", "flows")
	assert.Equal(t, ExitFindings, code)
	assert.Contains(t, errOut, "starboard.yaml:1: error yaml-syntax: ")
}

// TestMigrateFlowsCannotWrite: a flow that cannot be written fails the run.
func TestMigrateFlowsCannotWrite(t *testing.T) {
	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Skip("needs a folder that refuses writes")
	}
	dir := flowProject(t, map[string]string{"docs/flows/flows/old.md": oldFlow})
	folder := filepath.Join(dir, "docs/flows/flows")
	require.NoError(t, os.Chmod(folder, 0o500))       //nolint:gosec // a folder needs its x bit
	t.Cleanup(func() { _ = os.Chmod(folder, 0o700) }) //nolint:gosec // as above
	code, _, errOut := run("--dir", dir, "migrate", "flows")
	assert.NotEqual(t, ExitOK, code)
	assert.NotEmpty(t, errOut)
}
