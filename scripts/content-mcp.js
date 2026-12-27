import { fileURLToPath } from 'node:url'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { ContentError, contentOrigin } from '../mcp/contentClient.js'
import { createContentMcp } from '../mcp/server.js'

// Generate paths for this installation, without reading or embedding a bearer token.
function configuration(client, origin) {
  const command = process.execPath
  const args = [fileURLToPath(import.meta.url)]
  if (client === 'codex') {
    return [
      '[mcp_servers.pajulahti]',
      'command = ' + JSON.stringify(command),
      'args = ' + JSON.stringify(args),
      'env_vars = ["GUIDE_CONTENT_TOKEN"]',
      '[mcp_servers.pajulahti.env]',
      'GUIDE_CONTENT_ORIGIN = ' + JSON.stringify(origin),
    ].join('\n')
  }
  const tokens = {
    claude: '${PAJULAHTI_CLAUDE_TOKEN}',
    copilot: '${PAJULAHTI_COPILOT_TOKEN}',
    vscode: '${input:pajulahti-token}',
  }
  const env = { GUIDE_CONTENT_ORIGIN: origin, GUIDE_CONTENT_TOKEN: tokens[client] }
  const pajulahti = { type: 'stdio', command, args, env }
  if (client === 'copilot') pajulahti.tools = ['*']
  if (client !== 'vscode') return JSON.stringify({ mcpServers: { pajulahti } }, null, 2)
  const inputs = [
    { type: 'promptString', id: 'pajulahti-token', description: 'Pajulahti Content API key', password: true },
  ]
  return JSON.stringify({ servers: { pajulahti }, inputs }, null, 2)
}

try {
  const args = process.argv.slice(2)
  const origin = contentOrigin(process.env.GUIDE_CONTENT_ORIGIN)
  if (
    args.length === 2 &&
    args[0] === '--config' &&
    ['codex', 'claude', 'copilot', 'vscode'].includes(args[1])
  ) {
    console.log(configuration(args[1], origin))
  } else if (args.length) {
    throw new ContentError(
      'configuration',
      'Usage: node scripts/content-mcp.js [--config codex|claude|copilot|vscode]',
    )
  } else {
    // In server mode stdout belongs exclusively to the MCP transport.
    const server = await createContentMcp(origin, process.env.GUIDE_CONTENT_TOKEN)
    await server.connect(
      new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: 1024 * 1024 }),
    )
  }
} catch (error) {
  console.error(error instanceof ContentError ? error.message : 'Unable to start the Pajulahti MCP server.')
  process.exitCode = 1
}
