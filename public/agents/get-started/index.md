---
title: "Get started with your agent"
description: "Set up Claude Code, Codex, Cursor, Copilot, Gemini or Aider to read and edit your Starboard reference in ten minutes. Install the command, the skills and the MCP server, then ask for a first change."
---

# Get started with your agent

Starboard is built to be edited by coding agents as well as by people. An
agent that knows Starboard can answer "which flows reach this screen?",
propose a new screen for review, and build it on one platform, and
`starboard lint` checks every change it makes before you see it.

This page sets that up from nothing in about ten minutes. The pages after it
go deeper into each part:

| Page | What it covers |
| --- | --- |
| [The command line for agents](../command-line/) | Installing `starboard`, and the commands and JSON output an agent relies on. |
| [Install and use the skills](../skills/) | The four skills, installing them for each agent, the hooks, and prompts that use each skill. |
| [Connect the MCP server](../mcp/) | Typed tools for reading and editing, set up for each agent, and the preview-then-write cycle. |
| [Walkthrough: plan and build a screen](../walkthrough/) | A whole session with an agent, from an empty folder to a shipped screen. |

## Three ways an agent can use Starboard

- **The command and the skills.** The agent runs `starboard` in a terminal,
  like you would. The skills are short runbooks that tell it which files to
  read, which commands to run after an edit and how to fix what lint finds.
  This works with every agent that can run commands.
- **The MCP server.** `starboard mcp` gives the agent typed tools
  (`starboard_screen_get`, `starboard_screen_set`, `starboard_lint` and
  more), so it can read one screen instead of the whole registry and preview
  each edit before it writes. Use it with the skills, which tell the agent to
  prefer the tools when they are there.
- **The agent panel in the app.** The web and desktop apps have an Agent
  panel that edits the open project through the same tools, with your API
  key or the Claude Code or Codex already on your computer. You see a diff
  of every change before it is applied. The
  [agent panel guide](../../guides/agent-panel/) covers it; the rest of this
  section is about agents that work in your repository.

## 1. Install the command

The quickest way is the desktop app: [download it](https://starboard.uijig.com/#download),
open it, and choose **Install Command Line Tools…** from the **Starboard**
menu on macOS or the **Help** menu on Windows and Linux. With Go 1.27 or
later you can instead run:

```text
go install github.com/c65llc/starboard/cmd/starboard@latest
```

Open a new terminal and check that it runs:

<!-- verified: empty mkdir .claude -->
```bash
starboard version
```

The agent runs the same `starboard` you do, so it must be on the `PATH` the
agent sees. If your agent runs inside an editor, restart the editor after
installing. [The command line for agents](../command-line/) lists the other
ways to install it.

## 2. Open a project

Work in a repository that has a `starboard.yaml`. To try this on a new one,
make an empty folder. If you use Claude Code and have not run it there yet,
create its `.claude/` folder, which is how Starboard tells which agent you
use (step 3):

```bash
mkdir .claude
```

Then create a project for the web:

<!-- verified: empty mkdir .claude -->
```bash
starboard init --platform web
```

`init` writes `starboard.yaml`, a screen registry with one screen
(`docs/flows/screens.yaml`), an example flow, and the generated pages.

## 3. Install the skills

<!-- verified: empty mkdir .claude -->
```bash
starboard skills install
```

Starboard looks at the project root to see which agents you use: a
`.claude/` folder means Claude Code, `AGENTS.md` means Codex, `.cursor/`
means Cursor, and so on. Here it found the `.claude/` folder and wrote one
skill per folder:

<!-- output -->
```text
agents: claude-code (detected)
wrote .claude/skills/starboard-adopt/SKILL.md
wrote .claude/skills/starboard-implement/SKILL.md
wrote .claude/skills/starboard-propose/SKILL.md
wrote .claude/skills/starboard/SKILL.md
4 written, 0 unchanged, 0 staged
```

If nothing is detected, name the agent: `--agent claude-code`, `codex`,
`cursor`, `copilot`, `gemini` or `aider`. Commit the installed files and
`.starboard/skills.lock.json`, so everyone who clones the repository gets
the same skills.

## 4. Connect the MCP server

Print the configuration for your agent:

<!-- verified: empty mkdir .claude -->
```bash
starboard skills mcp claude-code
```

<!-- output -->
```text
{
  "mcpServers": {
    "starboard": {
      "type": "stdio",
      "command": "starboard",
      "args": [
        "mcp"
      ]
    }
  }
}
```

Save it as `.mcp.json` at the project root (merge it in if the file already
exists), then restart the agent. Claude Code asks once whether to trust the
project's server; say yes. For Cursor, Copilot, Gemini and Codex, run the
same command with their name: it prints their format and says which file it
goes in. Starboard never edits your agent's settings itself.

## 5. Add the check after every edit (Claude Code)

The skills already tell the agent to run `starboard fmt` and
`starboard lint` after each edit. With Claude Code, a hook makes it
automatic:

<!-- verified: empty mkdir .claude -->
```bash
starboard skills hooks claude-code
```

Merge what it prints into `.claude/settings.json`. After every edit to the
reference, Claude Code then runs `starboard hook claude-code`, and if lint
finds a problem the agent is told and fixes it before it carries on. The
[skills page](../skills/#check-every-edit-with-a-hook) shows the hook for
other agents and for git.

## 6. Ask for a change

Start your agent in the project and ask in plain words. For example:

> Propose a sign-in screen for the web app, reached from Get started on the
> home screen, with email and password fields. Add a flow for it.

With the skills installed, the agent picks up `starboard-propose`: it adds
the screen and the flow as `proposed`, runs `starboard lint` until it is
clean, regenerates the pages, and shows you the result. Check the new
wireframe yourself with:

<!-- verified: empty mkdir .claude -->
```bash
starboard render home.main
```

(`home.main` is the screen `init` wrote; use your new screen's ID.) Then try:

> Implement the sign-in screen on web in `web/src/SignIn.tsx`.

`starboard-implement` writes the code and marks the screen `shipped`, with
the file's path, in the same change, so the reference and the code never
disagree. The [walkthrough](../walkthrough/) follows this whole session step
by step, including the lint errors the agent meets on the way and how it
fixes them.

## What to read next

- [Install and use the skills](../skills/), for every agent and the prompts
  that use each skill.
- [Connect the MCP server](../mcp/), for the typed tools and read-only mode
  for CI.
- [Working with coding agents](../../guides/agents/), the full reference for
  skills, hooks, ownership and upgrades.
- [UI Jig with agents](https://uijig.com/walkthroughs/agents-setup/), to set
  up Airframe, Starboard and Gantry together.
