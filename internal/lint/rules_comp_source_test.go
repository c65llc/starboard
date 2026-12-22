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

func TestRuleCompSourceInvalidShouldValidatePenpotAgainstConfiguredOrigin(t *testing.T) {
	const path = "/#/workspace?file-id=12345678-1234-1234-1234-123456789abc&page-id=23456789-1234-1234-1234-123456789abc&board-id=34567890-1234-1234-1234-123456789abc"
	runRule(t, "comp-source-invalid", []ruleCase{
		{name: "valid hosted", files: map[string]string{screensYML: screen + "    comp: {phone: {penpot: 'https://design.penpot.app" + path + "', file: comps/phone.png}}\n"}},
		{name: "valid configured", files: map[string]string{cfgFile: baseConfig + "penpot: {baseUrl: 'http://127.0.0.1:9287'}\n", screensYML: screen + "    comp: {phone: {penpot: 'http://127.0.0.1:9287" + path + "', file: comps/phone.png}}\n"}},
		{name: "mismatched origin", files: map[string]string{screensYML: screen + "    comp: {phone: {penpot: 'https://example.org" + path + "', file: comps/phone.png}}\n"}, want: []at{{screensYML, 6, "screens.a.one.comp.phone.penpot"}}},
		{name: "missing board", files: map[string]string{screensYML: screen + "    comp: {phone: {penpot: 'https://design.penpot.app/#/workspace?file-id=123', file: comps/phone.png}}\n"}, want: []at{{screensYML, 6, "screens.a.one.comp.phone.penpot"}}},
	})
	p := mkProject(t, with(map[string]string{screensYML: screen + "    comp: {phone: {penpot: 'https://sample-password@design.penpot.app" + path + "', file: comps/phone.png}}\n"}))
	findings := rule(t, "comp-source-invalid").Run(p, &Context{})
	assert.Len(t, findings, 1)
	for _, f := range findings {
		assert.NotContains(t, f.Message, "sample-password")
	}
}
