#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright 2026 C65 LLC
#
# site-hero.sh STARBOARD OUT — draw the landing page's hero pictures.
#
# The hero shows trip.timeline from examples/travel-app drawn in that
# example's design system (examples/travel-app/design, an Airframe project)
# with starboard render, so the pictures show what a linked design system
# does to the wireframes: the desktop and tablet in the light appearance,
# the phone in the dark one. Writes OUT/trip.timeline.<form>.svg.
set -euo pipefail

if [ "$#" -ne 2 ]; then
	echo "usage: $0 STARBOARD OUT" >&2
	exit 2
fi
bin=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
out=$(mkdir -p "$2" && cd "$2" && pwd)
project=examples/travel-app

"$bin" --dir "$project" render --theme --form-factor web-wide trip.timeline -o "$out/trip.timeline.web-wide.svg" > /dev/null
"$bin" --dir "$project" render --theme --form-factor web-narrow trip.timeline -o "$out/trip.timeline.web-narrow.svg" > /dev/null
"$bin" --dir "$project" render --mode appearance=dark --form-factor phone trip.timeline -o "$out/trip.timeline.phone.svg" > /dev/null
