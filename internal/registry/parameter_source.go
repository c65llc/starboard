// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"fmt"
	"regexp"
	"strings"

	"go.yaml.in/yaml/v3"
)

var parameterShortTagPattern = regexp.MustCompile(`^!![a-z]+$`)

// parameterSourceLiteral preserves scalar identity even when its tag is a URI.
// Verbatim tag URIs need percent escaping independently of their quoted value.
func parameterSourceLiteral(node *yaml.Node) string {
	tag := node.ShortTag()
	if !parameterShortTagPattern.MatchString(tag) {
		const uriPunctuation = "-;/?:@&=+$,_.!~*'()[]#"
		const hexadecimal = "0123456789ABCDEF"
		uri := node.LongTag()
		escaped := make([]byte, 0, len(uri))
		for index := range len(uri) {
			character := uri[index]
			if character >= 'a' && character <= 'z' || character >= 'A' && character <= 'Z' || character >= '0' && character <= '9' || strings.ContainsRune(uriPunctuation, rune(character)) {
				escaped = append(escaped, character)
			} else {
				escaped = append(escaped, '%', hexadecimal[character>>4], hexadecimal[character&15])
			}
		}
		tag = "!<" + string(escaped) + ">"
	}
	return fmt.Sprintf("%s %q", tag, node.Value)
}
