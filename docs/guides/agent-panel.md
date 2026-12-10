---
title: The agent chat panel
description: Chat with the AI model you choose inside Starboard's web app; it reads and edits screens and flows with Starboard's own tools, and nothing is saved until you apply its changes.
---

The web app has an **Agent** panel: a chat with the AI model you choose,
which reads and edits the open project through the same tools Starboard's
[MCP server](../agents/) gives a coding agent. Ask it to add a screen, move a
region or write a flow, and it proposes the change; you see a diff of every
file it would touch, and apply or discard it.

## Set it up

1. Open a project and choose **Agent** in the header.
2. Pick a provider: **Anthropic**, or **OpenAI or compatible** for OpenAI,
   OpenRouter, or a model server on your own machine (Ollama, LM Studio) at
   `http://localhost`.
3. Check the API address and model, paste an API key, and **Save**.

The key stays in the tab's memory and is gone when you close it, unless you
tick **Remember the key in this browser**, which keeps it in the browser's
local storage. It is sent only to the API address you gave, which must be
https or this machine. The page's content security policy lets it reach only
Anthropic, OpenAI, OpenRouter and `localhost`.

## How a change is made

- The agent reads the project with Starboard's tools: queries, screens,
  flows, references, lint and wireframes. What the project says reaches the
  model inside `<untrusted-data>` fences, which the model is told are data,
  not instructions.
- Its writes go to a copy of the project in the page: later reads see them,
  your files do not. The **Proposed changes** card lists each file with a
  diff.
- **Apply** saves the changes through the app's own checked write, only if
  the files still hold what the agent started from; otherwise nothing is
  written and the panel says so. **Undo** writes back what an apply
  replaced, on the same condition. **Discard** drops them, and the agent is
  told.

The project's files go to the provider you chose as the agent reads them.

## Where it is offered

The panel is in the web app today. The desktop app (keys kept in the
operating system's keychain, and your own Claude Code, Codex or Gemini CLI
as the agent) and the VS Code panel follow.
