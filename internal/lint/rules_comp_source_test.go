// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package lint

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRuleCompSourceInvalidShouldValidateFrameURLsOffline(t *testing.T) {
	runRule(t, "comp-source-invalid", []ruleCase{
		{name: "valid mixed sources", files: map[string]string{screensYML: screen + "    comp: {phone: {figma: 'https://www.figma.com/design/Key/Plans?node-id=1-2', file: comps/phone.png}, web-wide: comps/web.png}\n"}},
		{name: "invalid sources", files: map[string]string{screensYML: screen + "    comp: {phone: {figma: 'https://figma.com/design/Key/Plans', file: comps/phone.png}, web-wide: {figma: 'https://secret-token@figma.com/design/Key/Plans?node-id=1-2', file: comps/web.png}}\n"}, want: []at{{screensYML, 6, "screens.a.one.comp.phone.figma"}, {screensYML, 6, "screens.a.one.comp.web-wide.figma"}}},
	})
	p := mkProject(t, with(map[string]string{screensYML: screen + "    comp: {phone: {figma: 'https://secret-token@figma.com/design/Key/Plans?node-id=1-2', file: comps/phone.png}}\n"}))
	for _, finding := range rule(t, "comp-source-invalid").Run(p, &Context{}) {
		assert.NotContains(t, finding.Message, "secret-token")
		assert.Contains(t, finding.Message, "Use an HTTPS Figma frame URL")
	}
}
