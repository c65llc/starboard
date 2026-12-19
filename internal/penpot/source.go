// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Package penpot defines offline Penpot instance and workspace board identities.
package penpot

import (
	"net"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

// DefaultOrigin is the hosted instance used when no instance is configured.
const DefaultOrigin = "https://design.penpot.app"

const maxURLBytes = 4096

// Source identifies a board in one configured instance. It contains no
// authentication material and retains the team only when the link supplied it.
type Source struct {
	Origin, TeamID, FileID, PageID, BoardID string
}

// InvalidSourceError retains a fixed safe reason without a rejected URL.
type InvalidSourceError struct{ Reason string }

func (e *InvalidSourceError) Error() string {
	return e.Reason + ". Configure the Penpot origin and copy a workspace board link without credentials"
}

var (
	uuid      = regexp.MustCompile(`^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$`)
	hostLabel = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)
)

// ParseOrigin validates and normalizes an instance origin. HTTPS is required
// except for explicitly loopback HTTP development instances. A missing setting
// selects DefaultOrigin. Paths, queries, fragments and credentials are refused.
func ParseOrigin(address string) (string, error) {
	if address == "" {
		return DefaultOrigin, nil
	}
	u, err := parseURL(address)
	if err != nil {
		return "", err
	}
	if !rootPath(u) || u.ForceQuery || u.RawQuery != "" || strings.Contains(address, "#") {
		return "", &InvalidSourceError{"The Penpot base URL must contain only the instance origin"}
	}
	return origin(u)
}

// ParseSource accepts the workspace board link used by Penpot's Copy link to
// board action. The file, page and board UUIDs must each occur exactly once.
// No request or credential lookup occurs; the instance must match baseOrigin.
func ParseSource(address, baseOrigin string) (Source, error) {
	configured, err := ParseOrigin(baseOrigin)
	if err != nil {
		return Source{}, err
	}
	u, err := parseURL(address)
	if err != nil {
		return Source{}, err
	}
	actual, err := origin(u)
	if err != nil {
		return Source{}, err
	}
	if actual != configured {
		return Source{}, &InvalidSourceError{"The Penpot board URL is outside the configured instance"}
	}
	if !rootPath(u) || u.ForceQuery {
		return Source{}, &InvalidSourceError{"The Penpot board URL must use the instance root"}
	}
	// Penpot 2.20 routes through ?screen=workspace; older installations
	// use #/workspace. Accept either unambiguous spelling.
	currentRoute := u.RawQuery != ""
	queryText := u.RawQuery
	if currentRoute {
		if strings.Contains(address, "#") {
			return Source{}, &InvalidSourceError{"The Penpot workspace URL mixes query and fragment routes"}
		}
	} else {
		route, fragmentQuery, ok := strings.Cut(u.EscapedFragment(), "?")
		if !ok || route != "/workspace" {
			return Source{}, &InvalidSourceError{"The Penpot board URL must name a workspace board"}
		}
		queryText = fragmentQuery
	}
	query, err := url.ParseQuery(queryText)
	if err != nil {
		return Source{}, &InvalidSourceError{"The Penpot workspace query cannot be parsed"}
	}
	if currentRoute {
		screen := query["screen"]
		if len(screen) != 1 || screen[0] != "workspace" {
			return Source{}, &InvalidSourceError{"The Penpot board URL must name exactly one workspace screen"}
		}
		delete(query, "screen")
	}
	for name, values := range query {
		if len(values) != 1 {
			return Source{}, &InvalidSourceError{"The Penpot workspace query repeats a parameter"}
		}
		switch name {
		case "file-id", "page-id", "board-id", "team-id", "component-id":
			if !uuid.MatchString(values[0]) {
				return Source{}, &InvalidSourceError{"The Penpot workspace ID must be a UUID"}
			}
		case "layout":
			switch values[0] {
			case "layers", "assets", "tokens", "design", "prototype", "inspect":
			default:
				return Source{}, &InvalidSourceError{"The Penpot workspace layout parameter is unsupported"}
			}
		case "update-layout":
			if values[0] != "" {
				return Source{}, &InvalidSourceError{"The Penpot workspace update-layout flag must be empty"}
			}
		default:
			return Source{}, &InvalidSourceError{"The Penpot workspace URL contains an unsupported parameter"}
		}
	}
	if query.Get("file-id") == "" || query.Get("page-id") == "" || query.Get("board-id") == "" {
		return Source{}, &InvalidSourceError{"The Penpot workspace URL needs file-id, page-id and board-id"}
	}
	return Source{
		Origin: actual, TeamID: strings.ToLower(query.Get("team-id")),
		FileID: strings.ToLower(query.Get("file-id")), PageID: strings.ToLower(query.Get("page-id")),
		BoardID: strings.ToLower(query.Get("board-id")),
	}, nil
}

func parseURL(address string) (*url.URL, error) {
	if len(address) == 0 || len(address) > maxURLBytes || strings.ContainsFunc(address, func(r rune) bool {
		return unicode.IsSpace(r) || unicode.IsControl(r)
	}) {
		return nil, &InvalidSourceError{"The Penpot URL is empty, oversized or contains whitespace"}
	}
	u, err := url.Parse(address)
	if err != nil {
		return nil, &InvalidSourceError{"The Penpot URL cannot be parsed"}
	}
	return u, nil
}

func rootPath(u *url.URL) bool {
	return u.EscapedPath() == "" || u.EscapedPath() == "/"
}

func origin(u *url.URL) (string, error) {
	host := strings.ToLower(u.Hostname())
	if !validHostname(host) || u.User != nil || u.Opaque != "" || strings.HasSuffix(u.Host, ":") {
		return "", &InvalidSourceError{"The Penpot URL must have a host and no credentials"}
	}
	if u.Scheme != "https" && (u.Scheme != "http" || (host != "localhost" && !net.ParseIP(host).IsLoopback())) {
		return "", &InvalidSourceError{"The Penpot instance requires HTTPS or explicit loopback HTTP"}
	}
	port := u.Port()
	if port != "" {
		n, err := strconv.Atoi(port)
		if err != nil || n < 1 || n > 65535 {
			return "", &InvalidSourceError{"The Penpot instance port is invalid"}
		}
		if (u.Scheme == "https" && n == 443) || (u.Scheme == "http" && n == 80) {
			port = ""
		} else {
			port = strconv.Itoa(n)
		}
	}
	if port != "" {
		host = net.JoinHostPort(host, port)
	} else if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	return u.Scheme + "://" + host, nil
}

// validHostname accepts IP literals and canonical DNS labels (including
// punycode) without looking up a host. Scoped IPv6 addresses and malformed
// host names are refused before any later network stage sees them.
func validHostname(host string) bool {
	if net.ParseIP(host) != nil {
		return true
	}
	if len(host) > 253 {
		return false
	}
	for _, label := range strings.Split(host, ".") {
		if !hostLabel.MatchString(label) {
			return false
		}
	}
	return true
}
