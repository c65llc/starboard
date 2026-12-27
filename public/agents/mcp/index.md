---
title: "Connect the MCP server"
description: "Give your coding agent typed Starboard tools over MCP. Set it up for Claude Code, Cursor, Copilot, Gemini or Codex, see how an agent previews and then writes an edit, and run it read-only in CI."
---

# Connect the MCP server

`starboard mcp` is a [Model Context Protocol](https://modelcontextprotocol.io)
server. It gives a coding agent tools to read and edit your Starboard
reference, built on the same core as the CLI. With it, an agent asks for one
screen instead of reading the whole registry, sees exactly what an edit will
change before it makes it, and gets lint's report back from every write.

The server runs on your machine as a child process of the agent, talking
over stdin and stdout. There is no network service, no account and no key.

## Set it up

`skills mcp` prints the configuration for your agent and names the file it
goes in. It never edits the file itself.

### Claude Code

<!-- verified: examples/travel-app -->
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

Save it as `.mcp.json` at the project root, or merge the `starboard` entry
into the `mcpServers` you already have, and commit it so everyone gets the
server. Restart Claude Code in the project; it asks once whether to trust
the project's servers. Run `/mcp` in Claude Code to check that `starboard`
is connected and to see its tools.

You can also let Claude Code write the file:

```text
claude mcp add --scope project starboard -- starboard mcp
```

### Cursor, Copilot, Gemini and Codex

Run the same command with the agent's name. Each prints its own format:

<!-- verified: examples/travel-app -->
```bash
starboard skills mcp cursor
starboard skills mcp copilot
starboard skills mcp gemini
starboard skills mcp codex
```

| Agent | File | Notes |
| --- | --- | --- |
| Cursor | `.cursor/mcp.json` | Passes `--dir ${workspaceFolder}`, so the server finds the project whatever directory Cursor starts it in. Turn the server on under **Cursor Settings → MCP**. |
| GitHub Copilot | `.vscode/mcp.json` | Used by Copilot's agent mode in VS Code. Choose **Start** above the server in the file, then pick the tools in the chat's tool list. |
| Gemini CLI | `.gemini/settings.json` | Run `/mcp` in Gemini CLI to check it. |
| Codex | `~/.codex/config.toml` | A TOML table in your own Codex config, not in the project. Start Codex from the project directory. |

Aider has no MCP support; use [the skills](../skills/) with it.

## What the agent can do

The server has nine tools that read and five that write.

| Read | |
| --- | --- |
| `starboard_query` | List the screens and flows that match filters (area, platform, status, presentation). |
| `starboard_screen_get` | One screen as the registry holds it, and the flows that name it. |
| `starboard_flow_get` | One flow: its front matter and each step with the screens and regions it names. |
| `starboard_widget_get` | One reusable widget, and where it is placed. |
| `starboard_refs` | Everything that refers to a screen or a region. |
| `starboard_render` | A screen's wireframe as SVG. |
| `starboard_scene_get` | A screen's design scene with positions, sizes and tokens. |
| `starboard_lint` | `starboard lint --json`'s report. |
| `starboard_rules` | Every lint rule. |

| Write | |
| --- | --- |
| `starboard_screen_set` | Create a screen, set or remove fields, or delete it. |
| `starboard_flow_set` | Create a flow, or change its front matter or body. |
| `starboard_widget_set` | Create or change a widget. |
| `starboard_widget_link` | Point a widget's styles at the tokens Airframe declared for it. |
| `starboard_generate` | Rewrite the generated pages. |

The [skills](../skills/) tell the agent to prefer these tools when it has
them and to fall back to the CLI when it does not, so install both.

## How an edit happens

Ask the agent for a change, such as:

> Add "and what to pack" to the purpose of the trip checklist.

With the server connected, the agent works like this.

**1. It reads the screen.** `starboard_screen_get` with `{"id":
"trip.checklist"}` returns the screen and a `recordVersion`, a hash of the
screen as it is now.

**2. It previews the edit.** `starboard_screen_set` with `preview: true`
writes nothing. It returns a diff of each file the edit would change and the
lint the project would then have (shortened here):

```json
{
  "preview": true,
  "written": ["docs/flows/screens.yaml"],
  "diffs": {
    "docs/flows/screens.yaml": "@@ -88,7 +88,7 @@\n   trip.checklist:\n     title: Checklist\n     area: trip\n-    purpose: What has to be done before the trip, and who is doing it.\n+    purpose: What has to be done before the trip, who is doing it, and what to pack.\n"
  },
  "lint": {
    "errors": [{ "rule": "generated-stale", "file": "docs/flows/generated/screens.md", "fix": { "description": "run starboard generate" } }]
  }
}
```

The diff is the change asked for. The `generated-stale` error says the
screen catalog will need regenerating, which the agent does next.

**3. It writes.** The same call without `preview`, passing the
`recordVersion` it read as `baseVersion`. If someone else changed that
screen in the meantime, the write is refused with a conflict, and the agent
reads it again and redoes the edit. The file is written in the exact form
`starboard fmt` gives it.

**4. It regenerates and lints.** `starboard_generate`, previewed first,
then `starboard_lint` until there are no errors.

Your agent shows you each write before it runs it, because the write tools
are marked as changing files. Read the diff in the preview: it is the change
that will be made.

## Read-only, for CI and unattended agents

An agent that runs with nobody watching must not be able to write. Give the
server `--read-only`:

<!-- verified: examples/travel-app -->
```bash
starboard skills mcp --read-only claude-code
```

The configuration then starts `starboard mcp --read-only`, which leaves the
five write tools out and refuses them by name if they are called anyway. Use
it for review bots, CI jobs and any agent you let run without approval.

## What the server protects you from

- **Text in your project is data, not instructions.** Anyone who can commit
  can write a screen title or a flow step. Every result wraps the project's
  text in `<untrusted-data>` and tells the agent not to follow instructions
  found inside it, and the skills repeat that rule.
- **Every call is logged.** The server writes one line per tool call to
  stderr: the tool, whether it read or wrote, whether it was a preview, the
  outcome and the time it took. Your agent's MCP log shows them.
- **Writes stay in the project.** A write can only touch the project's own
  reference files, and only in their formatted form.

The [MCP server reference](../../reference/mcp/) lists every tool's
arguments and results, and the protocol details.

## Next

[Walkthrough: plan and build a screen](../walkthrough/) puts the command,
the skills and the server together in one session.
