// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

package registry

import (
	"fmt"
	"regexp"
	"slices"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/c65llc/starboard/internal/yamlx"
)

// Interaction is one entry of a region's or nav item's on: what a person
// does (Trigger) and what follows (Action). To is the screen navigate or
// open leads to; State is the state set-state sets, or the state navigate
// or open opens To in; Target is the region reveal or scroll-to acts on.
// Each is "" where the action takes none. Line is the entry's line.
type Interaction struct {
	Trigger, Action, To, State, Target string
	// Transition is the transition token that carries the entry's change,
	// as written ("@token:sheet-enter"), or "".
	Transition string
	Line       int
}

// TokenPrefix starts a reference to a design token, as transition: writes
// one.
const TokenPrefix = "@token:"

// tokenRefPattern is a transition: value: @token: and a token's name.
var tokenRefPattern = regexp.MustCompile(`^@token:[A-Za-z0-9][A-Za-z0-9._-]*$`)

// TokenName returns the name of the token ref names ("sheet-enter" for
// "@token:sheet-enter"), or "" when ref is not a token reference.
func TokenName(ref string) string {
	if !tokenRefPattern.MatchString(ref) {
		return ""
	}
	return strings.TrimPrefix(ref, TokenPrefix)
}

// transition reads a transition: value, a token reference.
func (p *parser) transition(e yamlx.Entry) string {
	v, ok := p.Str(e.V, e.Field)
	if ok && TokenName(v) == "" {
		p.Invalidf(e.V, e.Field, "%s must name a transition token as @token:<name>, such as @token:sheet-enter", e.Field)
		return ""
	}
	return v
}

// The actions an on entry may take.
const (
	ActionNavigate = "navigate"
	ActionBack     = "back"
	ActionDismiss  = "dismiss"
	ActionOpen     = "open"
	ActionToggle   = "toggle"
	ActionSetState = "set-state"
	ActionReveal   = "reveal"
	ActionScrollTo = "scroll-to"
)

// Actions are the actions an on entry may take, each with the fields it
// needs ("to", "state" or "target"); a field not listed is not allowed.
var Actions = map[string][]string{
	ActionNavigate: {"to"},
	ActionOpen:     {"to"},
	ActionBack:     nil,
	ActionDismiss:  nil,
	ActionToggle:   nil,
	ActionSetState: {"state"},
	ActionReveal:   {"target"},
	ActionScrollTo: {"target"},
}

// Triggers are the triggers that take no argument. key:<name> and
// after:<duration> take one (TriggerPattern).
var Triggers = map[string]bool{
	"tap": true, "long-press": true, "hover": true, "focus": true,
	"swipe-left": true, "swipe-right": true, "swipe-up": true, "swipe-down": true,
	"drag": true, "scroll-past": true,
}

// PathGestures are the triggers that follow a path across the screen, which
// WCAG 2.5.1 asks to have a single-pointer alternative.
var PathGestures = map[string]bool{
	"swipe-left": true, "swipe-right": true, "swipe-up": true, "swipe-down": true, "drag": true,
}

// keyPattern is a key: trigger's key, such as escape, enter or cmd+k, and
// afterPattern an after: trigger's delay: milliseconds, seconds or a
// duration token's name.
var (
	keyPattern   = regexp.MustCompile(`^key:[a-z0-9]+(\+[a-z0-9]+)*$`)
	afterPattern = regexp.MustCompile(`^after:([0-9]+(\.[0-9]+)?(ms|s)|[a-z][a-z0-9.-]*)$`)
)

// After returns the delay of an after: trigger, as written ("500ms",
// "motion.duration-long"), and whether trigger is one.
func After(trigger string) (string, bool) {
	return strings.CutPrefix(trigger, "after:")
}

// ValidTrigger reports whether trigger is one an on entry may have.
func ValidTrigger(trigger string) bool {
	return Triggers[trigger] || keyPattern.MatchString(trigger) || afterPattern.MatchString(trigger)
}

var interactionKeys = map[string]bool{"trigger": true, "action": true, "to": true, "state": true, "target": true, "transition": true}

// interactions reads an on list.
func (p *parser) interactions(f *yamlx.Entry) []Interaction {
	if yamlx.IsNull(f.V) {
		return nil
	}
	if f.V.Kind != yaml.SequenceNode {
		p.Invalidf(f.V, f.Field, "%s must be a list of interactions, such as {trigger: long-press, action: open, to: item.menu}", f.Field)
		return nil
	}
	var out []Interaction
	for i, c := range f.V.Content {
		ip := fmt.Sprintf("%s[%d]", f.Field, i)
		fields, ok := p.Mapping(c, ip, interactionKeys)
		if !ok {
			out = append(out, Interaction{Line: c.Line}) // keep later paths aligned
			continue
		}
		in := Interaction{Line: c.Line}
		has := map[string]bool{}
		for _, e := range fields {
			has[e.Key] = true
			if e.Key == "transition" {
				in.Transition = p.transition(e)
				continue
			}
			v, _ := p.Str(e.V, e.Field)
			switch e.Key {
			case "trigger":
				in.Trigger = v
			case "action":
				in.Action = v
			case "to":
				in.To = v
			case "state":
				in.State = v
			case "target":
				in.Target = v
			}
		}
		p.checkInteraction(c, ip, &in, has)
		out = append(out, in)
	}
	return out
}

// checkInteraction reports an entry's missing or unknown trigger, its
// unknown action, and the fields its action needs or does not take. An
// entry with a to and no action navigates.
func (p *parser) checkInteraction(n *yaml.Node, path string, in *Interaction, has map[string]bool) {
	switch {
	case !has["trigger"]:
		p.Invalidf(n, path, "%s.trigger is required: what a person does, such as tap, long-press or swipe-left", path)
	case in.Trigger != "" && !ValidTrigger(in.Trigger):
		p.Invalidf(n, path+".trigger",
			"unknown trigger %s; use tap, long-press, hover, focus, swipe-left, swipe-right, swipe-up, swipe-down, drag, scroll-past, key:<name> or after:<duration>", in.Trigger)
	}
	if !has["action"] {
		if !has["to"] {
			p.Invalidf(n, path, "%s.action is required unless the entry has a to, which navigates", path)
			return
		}
		in.Action = ActionNavigate
	}
	needs, known := Actions[in.Action]
	if !known {
		if in.Action != "" {
			p.Invalidf(n, path+".action", "unknown action %s; use navigate, back, dismiss, open, toggle, set-state, reveal or scroll-to", in.Action)
		}
		return
	}
	for _, field := range []string{"to", "state", "target"} {
		// navigate and open may also say which state they open their screen in.
		allowed := slices.Contains(needs, field) || field == "state" && slices.Contains(needs, "to")
		switch {
		case slices.Contains(needs, field) && !has[field]:
			p.Invalidf(n, path, "%s.%s is required: %s %s", path, field, in.Action, fieldUse[field])
		case !allowed && has[field]:
			p.Invalidf(n, path+"."+field, "%s takes no %s; remove it", in.Action, field)
		}
	}
	if p.inWidget && in.State != "" {
		p.Invalidf(n, path+".state", "%s.state is not allowed in a widget, which belongs to no screen; put the entry on the instance instead", path)
	}
}

// fieldUse says what an action needs a field for, for a message.
var fieldUse = map[string]string{
	"to":     "needs the screen it leads to",
	"state":  "needs the state it sets",
	"target": "needs the region it acts on",
}
