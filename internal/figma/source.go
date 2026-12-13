// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package figma defines Figma comp-source identities without network access.
package figma

import (
	"net/url"
	"strings"
)

// Source identifies a frame using the file key and colon-separated node ID
// expected by the Figma REST API. It contains no credentials or sharing query.
type Source struct {
	FileKey string
	NodeID  string
}

// InvalidSourceError describes a rejected frame URL without including its input.
// Reason is a fixed diagnostic suitable for output even for credentialed URLs.
type InvalidSourceError struct{ Reason string }

// Error reports the rejected property and the next step without leaking input.
func (e *InvalidSourceError) Error() string {
	return e.Reason + ". Use an HTTPS Figma frame URL with a file key and one node-id, without credentials"
}

// ParseSource extracts a design/file frame identity from address without network
// access. It returns InvalidSourceError for malformed or credentialed addresses.
// For example, /design/ExampleKey/Plans?node-id=1-2 identifies node 1:2.
func ParseSource(address string) (Source, error) {
	u, err := url.Parse(address)
	if err != nil {
		return Source{}, &InvalidSourceError{Reason: "The Figma source URL cannot be parsed"}
	}
	if u.Scheme != "https" || (u.Host != "www.figma.com" && u.Host != "figma.com") || u.User != nil || u.Fragment != "" {
		return Source{}, &InvalidSourceError{Reason: "The Figma source must use its HTTPS host without credentials, port or fragment"}
	}
	parts := strings.Split(strings.TrimPrefix(u.EscapedPath(), "/"), "/")
	if (len(parts) != 2 && len(parts) != 3) || (parts[0] != "design" && parts[0] != "file") || !alphanumeric(parts[1]) {
		return Source{}, &InvalidSourceError{Reason: "The Figma source must name a design or file key"}
	}
	query, err := url.ParseQuery(u.RawQuery)
	if err != nil {
		return Source{}, &InvalidSourceError{Reason: "The Figma source query cannot be parsed"}
	}
	for key := range query {
		// Copied Figma links contain UI/share options; credentials never belong here.
		switch key {
		case "node-id", "t", "m", "mode", "viewport", "scaling", "page-id", "p", "type", "starting-point-node-id", "show-proto-sidebar", "hide-ui":
		default:
			return Source{}, &InvalidSourceError{Reason: "The Figma source contains an unsupported query parameter"}
		}
	}
	ids := query["node-id"]
	if len(ids) != 1 {
		return Source{}, &InvalidSourceError{Reason: "The Figma source needs exactly one node-id"}
	}
	nodeID := strings.ReplaceAll(ids[0], "-", ":")
	left, right, ok := strings.Cut(nodeID, ":")
	if !ok || !digits(left) || !digits(right) {
		return Source{}, &InvalidSourceError{Reason: "The Figma source node-id must contain two numeric parts"}
	}
	return Source{FileKey: parts[1], NodeID: nodeID}, nil
}

func alphanumeric(value string) bool {
	if value == "" {
		return false
	}
	for _, c := range value {
		if (c < 'a' || c > 'z') && (c < 'A' || c > 'Z') && (c < '0' || c > '9') {
			return false
		}
	}
	return true
}

func digits(value string) bool {
	if value == "" {
		return false
	}
	for _, c := range value {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}
