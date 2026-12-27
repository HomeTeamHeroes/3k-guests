# Connect an assistant to Pajulahti

**The Pajulahti pilot uses Codex only.** Claude Code and GitHub Copilot activation is deferred. Their setup examples are retained for future use.

Codex starts the local MCP server as a Node process over standard input and output (`stdio`). The process calls the existing Content API over HTTP. It opens no listening port and needs no staff session, SQLite file or access to the app's data directory.

## 1. Prepare the connection

1. Run the [Node app](../README.md) with the Content API enabled. Static demos and the survey demo cannot serve this connection. The app can run on a different machine from the MCP client.
2. On the app server, [create one scoped key per connection](../README.md#manage-connections-on-the-server). Choose a distinct label so staff can identify each batch in **Assistant edits**. A key with no flags reads published content. Use `--draft` to review private content or `--draft-write` to prepare edits.
3. On the client machine, use Node 24 or newer and run `npm ci` in a trusted checkout. Keep the production data directory and staff credentials outside the assistant's workspace. The MCP tool restrictions apply to this connection. They do not limit any separate shell, browser or file access granted to an assistant.
4. The default origin is `http://127.0.0.1:4173`. For another server set `GUIDE_CONTENT_ORIGIN` **before generating the settings**. Use the origin only, for example `https://guide.example.org`. The process appends `/api/content/v1`, requires HTTPS beyond loopback and refuses redirects.

Example operator command for a seven-day editing key

```sh
npm run content-key -- create "Pajulahti · Marketing · Codex" --draft-write --days 7
```

The command displays the key once. Keep it in the connection's private environment or secret store. Never paste it into chat, a URL, a command argument or a tracked configuration file. Use a separate label and key for each additional client.

## 2. Generate settings for the client

Run the matching command from the project root on the machine that runs the client. Each command prints a configuration snippet with absolute paths and a reference to a secret. **Merge** the entry with any existing servers. The generator does not edit client files or provision credentials. Regenerate after moving the checkout or changing the Node path or API origin.

| Client | Command | Where to put the output |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/mcp/) | `node scripts/content-mcp.js --config codex` | Add the TOML tables to `~/.codex/config.toml`. Make `GUIDE_CONTENT_TOKEN` available to Codex. |

<details>
<summary>Deferred setup for Claude Code and GitHub Copilot</summary>

| Client | Command | Where to put the output |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/mcp) | `node scripts/content-mcp.js --config claude` | Use the `mcpServers` entry in a private Claude configuration. Make `PAJULAHTI_CLAUDE_TOKEN` available to Claude Code. The example below registers it locally for this project. |
| [GitHub Copilot in VS Code](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) | `node scripts/content-mcp.js --config copilot` | Add the portable `mcpServers` entry to `~/.copilot/mcp-config.json` or the file in `COPILOT_HOME`. Make `PAJULAHTI_COPILOT_TOKEN` available to Copilot. |

For Claude Code in PowerShell 7, run these commands to register the generated entry for the current project.

```powershell
$settings = node scripts/content-mcp.js --config claude | ConvertFrom-Json
$entry = $settings.mcpServers.pajulahti | ConvertTo-Json -Depth 5 -Compress
claude mcp add-json pajulahti $entry --scope local
```

If your VS Code session uses the older editor-managed [`servers` configuration](https://code.visualstudio.com/docs/agents/reference/mcp-configuration), use `node scripts/content-mcp.js --config vscode` instead. Merge both `servers` and `inputs` in the user MCP configuration. VS Code prompts privately for the key. Use one Copilot configuration per session.

</details>

Restart or reconnect the client after setting or rotating a key. The generated settings launch Node directly. For manual protocol testing the equivalent command is `node scripts/content-mcp.js` with `GUIDE_CONTENT_TOKEN` in the process environment. Standard output is reserved for MCP. Startup errors go to standard error. This local connection does not provide a hosted endpoint for Microsoft 365 Copilot or web connectors.

## 3. Check access and prepare a draft

Ask the assistant to **call `list_campuses` and report the permissions without changing anything**. The only campus should be `pajulahti`. A published-content key exposes three tools, a draft reader four and an editor six. The API checks the key again on every call.

| Tool | Minimum permission | Result |
| --- | --- | --- |
| `list_campuses` | `content:read` | Current campus and grants |
| `get_published_content` | `content:read` | Live guest content |
| `search_content` | `content:read` | Matching fields, stable IDs and excerpts from live content or an authorised draft |
| `get_draft` | `draft:read` | Private Finnish and English content and the current draft version |
| `validate_changes` | `draft:write` | Version and change summary without saving |
| `save_draft_changes` | `draft:write` | Changed fields, `saved` and the resulting draft version |

Start with a narrow search to avoid truncating long tool results. For example, call `search_content` with `{"source":"draft","query":"breakfast"}`. The default source is `live`. Search covers page, section and card text, IDs, schedule values and exception dates. It returns 10 matches by default, up to 25 with `limit`. Pass `nextOffset` as `offset` to continue.

Both read tools accept `{}` for the whole guide or IDs to narrow the response. For example, read `get_draft` with `{"pageId":"home","sectionId":"today","itemId":"breakfast"}`. The version applies to the whole draft.

Use the [Content API batch format](../README.md#edit-the-saved-draft) for validation and saving. Pass the same reviewed version and changes to both tools. Saving validates again and creates a private snapshot only when something changes. A conflict returns HTTP status 409 in the tool error. Reread the draft, compare the affected fields and rebuild the batch. If a save times out, check the draft before trying again. The MCP server never retries writes.

**Example request**

> Find the Pajulahti breakfast card. Compare the published and draft hours for 24 December 2027. Validate an exception of 8.00–10.00 in Finnish and 08:00–10:00 in English. Show me the proposed changes and wait for confirmation before saving the draft.

Only staff can [review snapshots, undo changes and publish](../README.md#review-and-undo-assistant-edits). The connection has no tools for staff operations, other campuses, shared settings, guest records, surveys, coupons or email.

## Automated checks

Run `node --test tests/mcp.test.js tests/content.test.js`. The tests use temporary keys, a temporary guide database and the official MCP SDK client. They launch the configured commands over stdio, check permissions and conflicts, and verify staff recovery and publication. They require no AI service account or production connection.
