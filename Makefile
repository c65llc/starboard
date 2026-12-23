# SPDX-License-Identifier: AGPL-3.0-only
# Copyright 2026 C65 LLC

SHELL := /bin/bash

COVERAGE_MIN  ?= 95
COVERPROFILE  := coverage.out
# golangci-lint from PATH, else where `go install` puts it.
GOLANGCI_LINT ?= $(or $(shell command -v golangci-lint 2>/dev/null),$(shell go env GOPATH)/bin/golangci-lint)

.DEFAULT_GOAL := help

.PHONY: help ci test cover lint actionlint wasm-vet fmt-check tidy-check spdx build app-chrome-check design-check examples-check docs-kinds docs-kinds-check site-hero site-hero-check wasm web-install web-test web-e2e vscode-test vscode-package desktop-cli desktop-app desktop-test desktop-build site sync-standards diff-standards worktree-gc

help: ## Show this help message
	@echo "Available targets:"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

ci: comps-workflow-check browser-gate-check merge-queue-check fmt-check spdx lint actionlint wasm-vet test cover tidy-check examples-check docs-kinds-check site-hero-check ## The Go gate; mirrors ci.yml's test, lint and actionlint jobs (the web job is make web-test web-e2e)

test: ## Run every test with the race detector and write coverage.out
	go test -race -coverprofile=$(COVERPROFILE) ./...

# Each package's share of coverage.out is fed to `go tool cover -func`, whose
# "total:" line is that package's statement-weighted coverage. Then every
# package `go list` reports with non-test Go files but that is absent from
# coverage.out is instrumented on its own: if that profile has any block, the
# package has statements nobody measured, and fails; if not (only
# declarations), it has nothing to cover and is skipped.
cover: test ## Fail if any package is under $(COVERAGE_MIN)% statement coverage
	@set -euo pipefail; \
	tmp=$$(mktemp -d); trap 'rm -rf "$$tmp"' EXIT; \
	mode=$$(head -n 1 $(COVERPROFILE)); \
	pkgs=$$(tail -n +2 $(COVERPROFILE) | sed -E 's|/[^/]+\.go:.*||' | sort -u); \
	fail=0; \
	for pkg in $$pkgs; do \
		{ echo "$$mode"; tail -n +2 $(COVERPROFILE) | awk -v pkg="$$pkg" '{ d = $$1; sub(/:.*/, "", d); sub(/\/[^\/]+$$/, "", d); if (d == pkg) print }'; } > "$$tmp/p.out"; \
		pct=$$(go tool cover -func="$$tmp/p.out" | awk '/^total:/ { sub(/%/, "", $$NF); print $$NF }'); \
		if awk -v p="$$pct" -v m="$(COVERAGE_MIN)" 'BEGIN { exit !(p + 0 < m + 0) }'; then \
			printf 'FAIL %6s%%  %s\n' "$$pct" "$$pkg"; fail=1; \
		else \
			printf 'ok   %6s%%  %s\n' "$$pct" "$$pkg"; \
		fi; \
	done; \
	listed=$$(go list -f '{{if .GoFiles}}{{.ImportPath}}{{end}}' ./...); \
	for pkg in $$listed; do \
		if printf '%s\n' "$$pkgs" | grep -qxF -- "$$pkg"; then continue; fi; \
		go test -count=1 -run '^$$' -coverprofile="$$tmp/m.out" "$$pkg" > /dev/null; \
		if [ -n "$$(tail -n +2 "$$tmp/m.out")" ]; then \
			printf 'FAIL  absent  %s (has statements, but is not in $(COVERPROFILE))\n' "$$pkg"; fail=1; \
		else \
			printf 'ok         -  %s (no statements)\n' "$$pkg"; \
		fi; \
	done; \
	if [ "$$fail" -ne 0 ]; then echo "cover: packages above are under $(COVERAGE_MIN)% or unmeasured" >&2; exit 1; fi

lint: ## golangci-lint with .golangci.yml; any finding fails
	$(GOLANGCI_LINT) run

# actionlint, pinned here and nowhere else: `go run` builds that exact
# module version, which the Go checksum database verifies. It runs
# shellcheck over each run: script when shellcheck is on PATH (it is on
# ubuntu-latest), so install it locally for the same result as CI.
ACTIONLINT_VERSION := v1.7.12

actionlint: ## Lint .github/workflows/*.yml with actionlint (and shellcheck, when installed)
	go run github.com/rhysd/actionlint/cmd/actionlint@$(ACTIONLINT_VERSION)

# The js/wasm entry point builds only for GOOS=js, so the plain `go vet`
# in golangci-lint never sees it. Classic encoding/json keeps the complete
# scene API within its unchanged size budget; test what the bundle links.
WASM_ENV := GOOS=js GOARCH=wasm GOEXPERIMENT=nojsonv2
wasm-vet: ## go vet the WebAssembly entry point for GOOS=js GOARCH=wasm
	$(WASM_ENV) go vet ./cmd/starboard-wasm/...
	@! $(WASM_ENV) go list -deps ./cmd/starboard-wasm | grep -E '^encoding/json/(v2|jsontext)$$' \
		|| { echo "starboard.wasm links json/v2; use the budgeted WASM_ENV backend" >&2; exit 1; }
	GOEXPERIMENT=nojsonv2 go test $$($(WASM_ENV) go list -deps -f '{{if not .Standard}}{{.ImportPath}}{{end}}' ./cmd/starboard-wasm | grep -E '^github.com/c65llc/starboard/(core|internal/)')

fmt-check: ## Fail if gofmt would change any file, or cannot read one
	@set -euo pipefail; \
	files=(); \
	while IFS= read -r -d '' f; do if [ -f "$$f" ]; then files+=("$$f"); fi; done \
		< <(git ls-files -z --cached --others --exclude-standard -- '*.go'); \
	if [ "$${#files[@]}" -eq 0 ]; then exit 0; fi; \
	out=$$(gofmt -l -- "$${files[@]}") || { echo "fmt-check: gofmt failed" >&2; exit 1; }; \
	if [ -n "$$out" ]; then echo "gofmt needed:"; echo "$$out"; exit 1; fi

tidy-check: ## Fail if go.mod or go.sum is untidy, uncommitted or untracked
	@set -euo pipefail; \
	go mod tidy -diff || { echo "tidy-check: run go mod tidy" >&2; exit 1; }; \
	st=$$(git status --porcelain -- go.mod go.sum); \
	if [ -n "$$st" ]; then echo "tidy-check: go.mod or go.sum is not committed:"; echo "$$st"; exit 1; fi

spdx: ## Fail if any Go, TypeScript or Rust file lacks the SPDX and copyright header
	./scripts/check-spdx.sh

build: ## Build the CLI to bin/starboard
	go build -o bin/starboard ./cmd/starboard

# The repository consumes pinned Airframe and Gantry releases and the Starboard
# CLI built from the current checkout.
AIRFRAME := go run github.com/c65llc/airframe/cmd/airframe@v0.25.0
GANTRY := go run github.com/c65llc/gantry/cmd/gantry@v0.16.0
# The app's chrome (web/app/airframe.yaml) extends Airframe's app-design base
# by path (extends.path), pinned at the same release's commit.
AIRFRAME_APP := $(AIRFRAME)

app-chrome-check: ## Check the app's chrome tokens: lint, and web/app/src/generated/chrome.css current
	$(AIRFRAME_APP) --root web/app lint --strict
	$(AIRFRAME_APP) --root web/app build --check

design-check: build app-chrome-check ## Check the website's tokens and rulings (ui-jig site-design), the repo's rulings and screen reference
	$(AIRFRAME) --root website lint --format gate
	$(AIRFRAME) --root website build --check
	$(GANTRY) --dir website lint --strict
	$(GANTRY) lint --strict
	$(GANTRY) generate --check
	bin/starboard lint --strict

# Every project under examples/ must stay clean, and the web app bundles
# examples/travel-app: strict lint also fails on unformatted files and stale
# generated pages, so zero findings means canonical and current too.
EXAMPLES := $(patsubst %/,%,$(wildcard examples/*/))

examples-check: design-check ## Lint the repository and examples with --strict
	@set -e; for dir in $(EXAMPLES); do \
		echo "starboard --dir $$dir lint --strict"; \
		bin/starboard --dir "$$dir" lint --strict; \
	done

# docs/reference/screens-yaml.md shows each region kind's YAML beside the
# wireframe starboard renders from it. The YAML is docs/reference/kinds/<kind>.yaml;
# docs-kinds renders <kind>.svg next to it, and docs-kinds-check fails if
# the committed pictures differ from a fresh render, or one is missing or extra.
KINDS_DIR := docs/reference/kinds

docs-kinds: build ## Render docs/reference/kinds/<kind>.svg from each <kind>.yaml
	./scripts/docs-kinds.sh bin/starboard $(KINDS_DIR) $(KINDS_DIR)

docs-kinds-check: build ## Fail if docs/reference/kinds/*.svg differ from what make docs-kinds renders
	@set -euo pipefail; \
	tmp=$$(mktemp -d); trap 'rm -rf "$$tmp"' EXIT; \
	./scripts/docs-kinds.sh bin/starboard $(KINDS_DIR) "$$tmp"; \
	if [ "$$(cd "$$tmp" && ls)" != "$$(cd $(KINDS_DIR) && ls -- *.svg)" ]; then \
		echo "docs-kinds-check: the .svg files in $(KINDS_DIR) do not match its .yaml fixtures; run make docs-kinds" >&2; exit 1; \
	fi; \
	for f in "$$tmp"/*.svg; do \
		if ! cmp -s "$$f" "$(KINDS_DIR)/$$(basename "$$f")"; then \
			echo "docs-kinds-check: $(KINDS_DIR)/$$(basename "$$f") is stale; run make docs-kinds" >&2; exit 1; \
		fi; \
	done

# The landing page's hero is trip.timeline from examples/travel-app, drawn
# in website/hero/design's design system (scripts/site-hero.sh). site-hero renders
# the pictures into website/public/hero; site-hero-check fails if the
# committed ones differ from a fresh render, or one is missing or extra.
HERO_DIR := website/public/hero

site-hero: build ## Render the landing page's hero pictures into website/public/hero
	./scripts/site-hero.sh bin/starboard $(HERO_DIR)

site-hero-check: build ## Fail if website/public/hero differs from what make site-hero renders
	@set -euo pipefail; \
	tmp=$$(mktemp -d); trap 'rm -rf "$$tmp"' EXIT; \
	./scripts/site-hero.sh bin/starboard "$$tmp"; \
	if [ "$$(cd "$$tmp" && ls)" != "$$(cd $(HERO_DIR) && ls)" ]; then \
		echo "site-hero-check: $(HERO_DIR) does not hold exactly the hero pictures; run make site-hero" >&2; exit 1; \
	fi; \
	for f in "$$tmp"/*.svg; do \
		if ! cmp -s "$$f" "$(HERO_DIR)/$$(basename "$$f")"; then \
			echo "site-hero-check: $(HERO_DIR)/$$(basename "$$f") is stale; run make site-hero" >&2; exit 1; \
		fi; \
	done

WASM_DIST := web/core/dist

# wasm_exec.js is the JavaScript half of Go's js/wasm ABI, so it is copied
# from the very toolchain that builds starboard.wasm, never vendored.
wasm: ## Build web/core/dist/starboard.wasm and copy the matching wasm_exec.js
	@mkdir -p $(WASM_DIST)
	$(WASM_ENV) go build -trimpath -ldflags="-s -w" -o $(WASM_DIST)/starboard.wasm ./cmd/starboard-wasm
	cp "$$(go env GOROOT)/lib/wasm/wasm_exec.js" $(WASM_DIST)/wasm_exec.js

# pnpm runs from inside web/: corepack picks the pnpm version from the
# packageManager field of the package.json nearest the working directory,
# and `pnpm -C web` from the root would run whatever pnpm is the default.
# SprigEdit, the flow description's editor, is a git submodule and part of
# the workspace, so a clone made without it fetches it first.
web-install: ## Install web/ dependencies from the committed lockfile
	@test -f web/vendor/sprigedit/package.json || git submodule update --init web/vendor/sprigedit
	cd web && pnpm install --frozen-lockfile

# The core tests compare the bundle against the CLI, so they need
# bin/starboard as well as the bundle. This is what the CI job `web` runs.
# pnpm -r covers every package of the workspace, so web/vscode's Vitest
# unit tests run here too; its integration tests are make vscode-test.
web-test: ## Lint, build and test the web/ workspace (web/vscode's unit tests included)
	node scripts/browser-gate.mjs -- $(MAKE) browser-web-test

browser-web-test: build wasm web-install
	cd web && pnpm lint
	cd web && pnpm build
	cd web && pnpm test

# Playwright against `vite preview` of web/app's production build, on
# Chromium, WebKit and Firefox (the CI job installs them with --with-deps).
web-e2e: ## Run web/app's Playwright tests
	node scripts/browser-gate.mjs -- $(MAKE) browser-web-e2e

browser-web-e2e: browser-web-test
	cd web/app && pnpm exec playwright install chromium webkit firefox
	cd web/app && pnpm e2e:ci

# The extension's integration tests, in VS Code 1.105.0 (engines.vscode's
# floor), which @vscode/test-electron downloads to web/vscode/.vscode-test/
# on the first run. On Linux without a display, run it under xvfb-run -a,
# as the CI job vscode does.
vscode-test: ## Build web/vscode and run its integration tests in VS Code 1.105.0
	node scripts/browser-gate.mjs -- $(MAKE) browser-vscode-test

browser-vscode-test: build wasm web-install
	cd web/vscode && pnpm run test:integration

# Packages the extension as web/vscode/starboard-vscode-$(VERSION).vsix and
# writes its SHA-256 beside it. vsce stamps VERSION into the package.json it
# packs and, with --no-update-package-json, leaves the committed file at
# 0.0.0-dev. LICENSE is committed in web/vscode so the .vsix carries it.
# release.yml runs this in its own job, away from the write token; the
# .vsix is built by `make vscode-package VERSION=<tag without the v>` and
# scripts/check-vsix.sh checks the result.
VERSION ?= 0.0.0-dev
vscode-package: build wasm web-install ## Package web/vscode as starboard-vscode-$(VERSION).vsix, with its SHA-256
	rm -f web/vscode/starboard-vscode-*.vsix web/vscode/starboard-vscode.sha256
	cd web/vscode && pnpm run build
	cd web/vscode && pnpm exec vsce package $(VERSION) --no-dependencies --no-update-package-json --no-git-tag-version --out starboard-vscode-$(VERSION).vsix
	cd web/vscode && (sha256sum starboard-vscode-$(VERSION).vsix 2>/dev/null || shasum -a 256 starboard-vscode-$(VERSION).vsix) > starboard-vscode.sha256

# The desktop app (web/desktop): Tauri serves web/app's desktop build from
# web/app/dist-desktop (vite.config.desktop.ts, entry src/desktop.tsx), and
# tauri::generate_context! embeds it when the Rust compiles, so it is built
# (after web/core, which pnpm's `^...` builds first) before any cargo
# command. The Rust is pinned in Cargo.lock: --locked.
DESKTOP_CRATE := web/desktop/src-tauri/Cargo.toml

# The starboard CLI the app carries (bundle.externalBin), which File →
# Install Command Line Tools… puts on PATH: for this machine at version dev
# unless the release names the version and target (universal-apple-darwin
# on macOS).
DESKTOP_CLI_VERSION ?= dev
DESKTOP_CLI_TARGET ?=

desktop-cli: ## Build the CLI the desktop app carries into web/desktop/src-tauri/binaries
	sh scripts/build-desktop-cli.sh $(DESKTOP_CLI_VERSION) $(DESKTOP_CLI_TARGET)

desktop-app: wasm web-install desktop-cli ## Build web/app's desktop bundle into web/app/dist-desktop, and the CLI it carries
	cd web && pnpm --filter "@c65llc/starboard-app^..." build
	cd web && pnpm --filter @c65llc/starboard-app run build:desktop

desktop-test: desktop-app ## Test the desktop app: cargo test in web/desktop/src-tauri, then the tauri host's and its undo routing's Vitest in web/app
	cargo test --locked --manifest-path $(DESKTOP_CRATE)
	cd web/app && pnpm exec vitest run test/unit/host-tauri.test.ts test/unit/desktop-edit.test.ts

desktop-build: desktop-app ## Build the desktop app and its bundles for this OS (tauri build), unsigned
	cd web/desktop && pnpm tauri build

# The website (starboard.uijig.com), as ci.yml's site job (site.yml) runs
# it: the PWA is built first because the site publishes it at /app/, and the
# checks compare the site with bin/starboard. pnpm runs inside website/.
# The VS Code extension is not built here: web-test and vscode-test build it.
site: ## Build starboard.uijig.com into website/dist and run its checks and Playwright tests
	node scripts/browser-gate.mjs -- $(MAKE) browser-site

browser-site: build wasm web-install
	cd web && pnpm -r --filter '!starboard-vscode' build
	cd website && pnpm install --frozen-lockfile
	cd website && pnpm exec playwright install chromium
	cd website && pnpm build
	bash website/scripts/test-csp-postbuild.sh
	bash website/scripts/test-check-links.sh
	cd website && pnpm test:unit
	node website/scripts/site-check.mjs
	node website/scripts/check-links.mjs
	cd website && pnpm e2e

# --- coding-standards targets (as written by .standards' install.sh) ---------
.PHONY: browser-web-test browser-web-e2e browser-vscode-test browser-site

sync-standards: ## Sync project standards to latest version (run from project root)
	@if [ -d ".standards" ]; then \
		./.standards/scripts/sync-standards.sh; \
	else \
		echo "❌ .standards directory not found. Run install script first."; \
		exit 1; \
	fi

diff-standards: ## Show what sync-standards would change (add --exit-code to gate CI)
	@if [ -d ".standards" ]; then \
		./.standards/scripts/diff-standards.sh; \
	else \
		echo "❌ .standards directory not found. Run install script first."; \
		exit 1; \
	fi

worktree-gc: ## Remove merged, gone and idle agent worktrees; report the rest (ARGS="--dry-run" to preview)
	@if [ -d ".standards" ]; then \
		./.standards/scripts/worktree-gc.sh $(ARGS); \
	else \
		echo "❌ .standards directory not found. Run install script first."; \
		exit 1; \
	fi

.PHONY: merge-queue-check
merge-queue-check: ## Verify merge-group events and routing
	node --test scripts/merge-queue.test.mjs

.PHONY: browser-gate-check
browser-gate-check: ## Verify shared resource lifecycle and module coverage
	cd web && node --test --experimental-test-coverage --test-coverage-include=../scripts/browser-queue.mjs --test-coverage-lines=95 ../scripts/browser-gate.test.mjs

.PHONY: figma-fidelity-test
figma-fidelity-test: ## Run the offline real-Gantry acceptance lane (set STARBOARD_GANTRY_ACCEPTANCE_BINARY)
	go test -race -tags=gantryintegration ./internal/cli -run '^TestFigmaCompsShouldFlowThroughRealGantryFidelity$$'

.PHONY: comps-workflow-check
comps-workflow-check: build ## Validate comp patch path, mode and PNG boundaries
	node --test --experimental-test-coverage --test-coverage-include=scripts/comps-patch.mjs --test-coverage-include=scripts/comps-workflow.mjs --test-coverage-lines=95 --test-coverage-branches=95 --test-coverage-functions=95 scripts/comps-patch.test.mjs scripts/comps-workflow.test.mjs
