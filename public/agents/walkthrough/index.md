---
title: "Walkthrough: plan and build a screen with an agent"
description: "A whole session with a coding agent, from an empty folder to a shipped screen. Propose a sign-in screen, review the wireframe, build it on web, and watch lint catch and fix the agent's mistakes along the way."
---

# Walkthrough: plan and build a screen with an agent

This walkthrough follows one session with a coding agent, from an empty
folder to a screen that is designed, reviewed and built. It shows what you
type, what the agent does, and the files and lint results in between, so
you know what to expect from your own agent and how to steer it.

The example uses Claude Code. Every step works the same with the other
agents once their skills are installed; only the install step differs (see
[Install and use the skills](../skills/)). Each `starboard` command on this
page is run by Starboard's own tests against the current release, and each
file is the one the agent writes.

## Set up the project

Make an empty folder, create Claude Code's `.claude/` folder in it (Claude
Code makes it on first run; making it now tells Starboard which agent you
use), and start a Starboard project for a web app:

```bash
mkdir .claude
```

<!-- verified: empty mkdir .claude -->
```bash
starboard init --platform web
```

`init` writes `starboard.yaml`, a registry with one screen, `home.main`,
and an example flow. Install the skills (the `.claude/` folder tells
Starboard you use Claude Code):

<!-- verified: empty mkdir .claude -->
```bash
starboard skills install
```

<!-- output -->
```text
agents: claude-code (detected)
wrote .claude/skills/starboard-adopt/SKILL.md
wrote .claude/skills/starboard-implement/SKILL.md
wrote .claude/skills/starboard-propose/SKILL.md
wrote .claude/skills/starboard/SKILL.md
4 written, 0 unchanged, 0 staged
```

Optionally, add the [hook](../skills/#check-every-edit-with-a-hook)
(`starboard skills hooks claude-code`) and the
[MCP server](../mcp/) (`starboard skills mcp claude-code`). The rest of this
page works with or without them: the hook only runs the checks the agent
would run anyway, and the server only changes how the agent reads and writes.
Commit, so you can see each change the agent makes as a diff, then start
Claude Code in the folder.

## Ask for a proposal

Describe the screen you want and where it fits. You do not need to name the
skill:

> Propose a sign-in screen for the web app. It's reached from Get started
> on the home screen, has email and password fields and a Sign in button
> that goes back home. Add a flow for it.

Claude Code sees that this matches `starboard-propose` and loads it. The
skill tells the agent to read `starboard.yaml` and the registry first, then
to express the change as `proposed` items. Its first draft of the registry
looks like this:

<!-- verified-file: empty docs/flows/screens.yaml -->
```yaml
screens:
  home.main:
    title: Home
    area: home
    purpose: The first screen people see. Replace it with one of your own.
    presentation: root
    status: proposed
    layout:
      - {region: title, kind: header, label: App name}
      - {region: start, kind: primary-action, label: Get started, to: account.sign-in}
  account.sign-in:
    title: Sign in
    area: account
    purpose: Lets a returning person sign in with their email and password.
    presentation: push
    status: proposed
    layout:
      - {region: title, kind: header, label: Sign in}
      - {region: email, kind: text-field, label: Email}
      - {region: password, kind: text-field, label: Password}
      - {region: submit, kind: primary-action, label: Sign in, to: home.main}
```

It added the screen, and a `to:` on the home screen's Get started region,
which is the navigation. Then, as the skill says, it checks:

<!-- verified: empty mkdir .claude exit 1 -->
```bash
starboard lint
```

<!-- output -->
```text
docs/flows/screens.yaml:11: warn orphan-screen: no flow references account.sign-in (screens.account.sign-in)
docs/flows/screens.yaml:13: error unknown-area: unknown area account; add it to areas in starboard.yaml (screens.account.sign-in.area)
docs/flows/screens.yaml:19: error unknown-kind: unknown region kind text-field (screens.account.sign-in.layout[1].kind)
docs/flows/screens.yaml:20: error unknown-kind: unknown region kind text-field (screens.account.sign-in.layout[2].kind)
3 errors, 1 warning
```

This is the moment the skills exist for. The agent made two guesses that
look reasonable and are wrong: an area that is not declared, and a region
kind that does not exist. (The agent reads `starboard lint --json`, which
gives the same findings as JSON; the text form is shown here because it is
shorter.) It fixes each finding by its rule:

- **`unknown-area`**: areas are listed in `starboard.yaml`, so it adds
  `account` there.
- **`unknown-kind`**: it checks the kinds the renderer knows (with
  `starboard schema screens`, or the [region kinds](../../reference/screens-yaml/#kinds)
  page) and uses `field`.
- **`orphan-screen`** is a warning: no flow mentions the screen yet. The flow
  it is about to write fixes that.

<!-- verified-file: empty starboard.yaml -->
```yaml
version: 1
platforms:
  web:
    formFactors: [web-narrow, web-wide]
    screenFiles: ['**/*.{tsx,svelte,vue}']
areas: [home, account]
```

<!-- verified-file: empty docs/flows/screens.yaml -->
```yaml
screens:
  home.main:
    title: Home
    area: home
    purpose: The first screen people see. Replace it with one of your own.
    presentation: root
    status: proposed
    layout:
      - {region: title, kind: header, label: App name}
      - {region: start, kind: primary-action, label: Get started, to: account.sign-in}
  account.sign-in:
    title: Sign in
    area: account
    purpose: Lets a returning person sign in with their email and password.
    presentation: push
    status: proposed
    layout:
      - {region: title, kind: header, label: Sign in}
      - {region: email, kind: field, label: Email}
      - {region: password, kind: field, label: Password}
      - {region: submit, kind: primary-action, label: Sign in, to: home.main}
```

Then it writes the flow: one ordered path through the screens, with a goal,
the path between them and numbered steps that point at regions with `@screen#region`.

<!-- verified-file: empty docs/flows/flows/sign-in.md -->
````markdown
---
id: sign-in
title: Sign in
status: proposed
actors: [person]
entry: home.main
---

# Sign in

**Goal:** a returning person gets back to their home screen.

---

```starboard-flow
@home.main
  #start -> @account.sign-in

@account.sign-in
  #submit -> @home.main
```

---

1. Open the app on @home.main and tap @home.main#start.
2. Enter an email in @account.sign-in#email and a password in @account.sign-in#password.
3. Tap @account.sign-in#submit to return to @home.main.
````

Finally it formats, regenerates the pages and lints again:

<!-- verified: empty mkdir .claude -->
```bash
starboard fmt
starboard generate
starboard lint
```

<!-- output -->
```text
wrote docs/flows/generated/app-map.md
wrote docs/flows/generated/flows.md
wrote docs/flows/generated/flows/sign-in.svg
wrote docs/flows/generated/screens.md
wrote docs/flows/generated/wireframes/account.sign-in.web-narrow.svg
wrote docs/flows/generated/wireframes/account.sign-in.web-wide.svg
0 errors, 0 warnings
```

`fmt` had nothing to change. `generate` added the new screen to the app map
and the screen catalog and drew its wireframes, at both of the web app's
form factors. Lint is clean, so the agent stops and summarises: the screen
`account.sign-in` and the flow `sign-in`, both proposed; the wireframes to
look at; and anything it wants you to decide, such as whether sign-in needs
a "forgot password" link.

## Review the proposal

Open the two wireframes under `docs/flows/generated/wireframes/`, or render
one yourself:

<!-- verified: empty mkdir .claude -->
```bash
starboard render account.sign-in
starboard render --form-factor web-wide account.sign-in
```

Read `git diff` too: the whole proposal is a few lines of YAML and one
Markdown file, which is what a reviewer sees in the pull request. If
something is wrong, say so in plain words ("put the Sign in button in a
footer on wide screens", "add a forgot password link that goes to a new
reset screen") and the agent edits the proposal and runs the checks again.
When you are happy, commit it, or open a pull request so the team can review
it first.

## Build it on web

Once the proposal is agreed, ask for it to be built, and name the platform:

> Implement the sign-in screen on web, in `web/src/SignIn.tsx`.

This matches `starboard-implement`. The agent writes the screen in the
platform's code, following the layout region by region:

<!-- verified-file: empty web/src/SignIn.tsx -->
```tsx
export function SignIn() {
  return (
    <form method="post" action="/session">
      <h1>Sign in</h1>
      <label>
        Email <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password <input name="password" type="password" autoComplete="current-password" required />
      </label>
      <button type="submit">Sign in</button>
    </form>
  );
}
```

In the same change, it records the file under `files.web` and marks the
screen `shipped` on web. The skill writes status per platform, so if you add
iOS later, the screen is still clearly unbuilt there:

<!-- verified-file: empty docs/flows/screens.yaml -->
```yaml
screens:
  home.main:
    title: Home
    area: home
    purpose: The first screen people see. Replace it with one of your own.
    presentation: root
    status: proposed
    layout:
      - {region: title, kind: header, label: App name}
      - {region: start, kind: primary-action, label: Get started, to: account.sign-in}
  account.sign-in:
    title: Sign in
    area: account
    purpose: Lets a returning person sign in with their email and password.
    presentation: push
    status:
      web: shipped
    files:
      web: [web/src/SignIn.tsx]
    layout:
      - {region: title, kind: header, label: Sign in}
      - {region: email, kind: field, label: Email}
      - {region: password, kind: field, label: Password}
      - {region: submit, kind: primary-action, label: Sign in, to: home.main}
```

And it checks again:

<!-- verified: empty mkdir .claude -->
```bash
starboard fmt --check
starboard generate
starboard lint --strict
```

<!-- output -->
```text
wrote docs/flows/generated/screens.md
0 errors, 0 warnings
```

The screen catalog changed, because it lists each screen's status and
files. Lint now also proves the file exists: had the agent written the code
somewhere else, or mistyped the path, `file-missing` would have said so.
The flow stays `proposed` until the home screen it starts from is built too;
the skill only marks a flow `shipped` when nothing it refers to is still
`proposed`.

If your project has a `capture.command`, the skill goes one step further and
runs `starboard capture account.sign-in` to screenshot the real screen, so
the agent (and you) can compare it with the design.

## What made this work

- **The skills** told the agent what to read, which status to use, and to
  run `fmt`, `generate` and `lint` after every edit.
- **Lint** turned the agent's guesses into findings with stable rule IDs it
  could act on, before you saw anything.
- **The reference** kept design and code apart: the proposal was reviewed
  as a few lines of text, and the build changed the status in the same
  commit as the code.

## Try more

- Ask questions: "Which screens does the sign-in flow touch?" "What would
  break if I removed the home screen?"
- Propose a change to a shipped screen: the skill adds a `proposed` region,
  so the change is visible before anyone builds it.
- In an existing app, ask the agent to adopt Starboard area by area with
  `starboard-adopt`.
- Use the [MCP server](../mcp/) and watch the agent preview each edit as a
  diff before it writes.

To do the same across Airframe, Starboard and Gantry together, follow
[a change with an agent](https://uijig.com/walkthroughs/agents-end-to-end/)
on uijig.com.
