// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package config

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseStorybookConfiguration(t *testing.T) {
	cfg, diagnostics := Parse([]byte("version: 1\nstorybook:\n  stories: ['web/**/*.stories.tsx', 'widgets/**/*.stories.ts']\n  url: https://design.example.test/storybook/\n"))
	require.Empty(t, diagnostics)
	require.NotNil(t, cfg.Storybook)
	assert.Equal(t, []string{"web/**/*.stories.tsx", "widgets/**/*.stories.ts"}, cfg.Storybook.Stories)
	assert.Equal(t, "https://design.example.test/storybook/?path=%2Fstory%2Fcomponents-card--default", cfg.Storybook.StoryURL("components-card--default"))
	cfg, diagnostics = Parse([]byte("version: 1\nstorybook: {stories: ['src/**/*.stories.ts']}\n"))
	require.Empty(t, diagnostics)
	require.NotNil(t, cfg.Storybook)
	assert.Empty(t, cfg.Storybook.StoryURL("components-card--default"))
	assert.Empty(t, (&Storybook{URL: ":"}).StoryURL("components-card--default"))
	assert.Empty(t, (&Storybook{URL: "https://design.example.test/"}).StoryURL(""))
	assert.Empty(t, (*Storybook)(nil).StoryURL("components-card--default"))
}

func TestParseStorybookRefusesUnsafePathsAndURLs(t *testing.T) {
	for _, fragment := range []string{
		"scalar", "{}", "{stories: []}", "{stories: [../other/*.stories.ts]}", "{stories: ['/outside/*.stories.ts']}", "{stories: ['C:/outside/*.stories.ts']}", "{stories: ['bad/[.stories.ts']}",
		"{stories: ['a/*.stories.ts', 'a/*.stories.ts']}", "{stories: ['a/*.stories.ts'], url: 'javascript:alert(1)'}", "{stories: ['a/*.stories.ts'], url: 'https://user@example.test/'}", "{stories: ['a/*.stories.ts'], url: 'https://example.test/?path=anything'}", "{stories: ['a/*.stories.ts'], url: 'https://example.test/#old'}", "{stories: ['a/*.stories.ts'], url: '/relative'}", "{stories: ['a/*.stories.ts'], url: 'https://%zz'}", "{stories: ['a/*.stories.ts'], url: 8}",
	} {
		_, diagnostics := Parse([]byte("version: 1\nstorybook: " + fragment + "\n"))
		require.NotEmpty(t, diagnostics, fragment)
		assert.Equal(t, "config-invalid", diagnostics[0].Rule, fragment)
	}
}
