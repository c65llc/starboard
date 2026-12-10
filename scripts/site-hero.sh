#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright 2026 C65 LLC
#
# site-hero.sh STARBOARD OUT — draw the landing page's hero pictures.
#
# The hero shows trip.timeline from examples/travel-app drawn in a design
# system (website/hero/design, an Airframe project), so the pictures show
# what linking one does to the wireframes. The example itself stays neutral
# (the apps' and their tests' project with no design), so this links the
# design into a copy of it, checks the copy lints clean with --strict, and
# draws it with starboard render: the desktop and tablet in the light
# appearance, the phone in the dark one. Writes OUT/trip.timeline.<form>.svg.
set -euo pipefail

if [ "$#" -ne 2 ]; then
	echo "usage: $0 STARBOARD OUT" >&2
	exit 2
fi
bin=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
out=$(mkdir -p "$2" && cd "$2" && pwd)

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
project="$tmp/travel-app"
cp -R examples/travel-app "$project"
cp -R website/hero/design "$project/design"
printf 'design:\n  path: design\n' >> "$project/starboard.yaml"
"$bin" --dir "$project" lint --strict > /dev/null

"$bin" --dir "$project" render --theme --form-factor web-wide trip.timeline -o "$out/trip.timeline.web-wide.svg" > /dev/null
"$bin" --dir "$project" render --theme --form-factor web-narrow trip.timeline -o "$out/trip.timeline.web-narrow.svg" > /dev/null
"$bin" --dir "$project" render --mode appearance=dark --form-factor phone trip.timeline -o "$out/trip.timeline.phone.svg" > /dev/null
