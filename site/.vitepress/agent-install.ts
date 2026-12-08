import { REPO_URL, SITE_URL } from './site.js';

export const MCP_URL = `${SITE_URL}/mcp`;
const REPO = 'koedame/mermaid-stepper';

const CURSOR_CONFIG_BASE64 = Buffer.from(JSON.stringify({ url: MCP_URL })).toString('base64');
export const CURSOR_LINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=mermaid-stepper&config=${encodeURIComponent(CURSOR_CONFIG_BASE64)}`;

export interface AgentRow {
  agent: string;
  mcp: string;
  skill: string;
}

export const AGENT_ROWS: AgentRow[] = [
  {
    agent: 'Claude Code',
    mcp: `\`claude mcp add --transport http mermaid-stepper ${MCP_URL}\``,
    skill: `\`claude plugin marketplace add ${REPO}\`, then \`claude plugin install mermaid-stepper@mermaid-stepper\``,
  },
  {
    agent: 'Codex (CLI, IDE extension)',
    mcp: `\`codex mcp add mermaid-stepper --url ${MCP_URL}\``,
    skill: `\`codex plugin marketplace add ${REPO}\`, then \`codex plugin add mermaid-stepper@mermaid-stepper\``,
  },
  {
    agent: 'Gemini CLI',
    mcp: `\`gemini mcp add --scope user --transport http mermaid-stepper ${MCP_URL}\``,
    skill: `\`gemini extensions install ${REPO_URL} --ref main\` (the skill and the server together)`,
  },
  {
    agent: 'GitHub Copilot CLI',
    mcp: `In \`~/.copilot/mcp-config.json\`: \`{"mcpServers":{"mermaid-stepper":{"type":"http","url":"${MCP_URL}","tools":["*"]}}}\``,
    skill: `\`copilot plugin marketplace add ${REPO}\`, then \`copilot plugin install mermaid-stepper@mermaid-stepper\``,
  },
  {
    agent: 'VS Code (GitHub Copilot)',
    mcp: `In \`.vscode/mcp.json\`: \`{"servers":{"mermaid-stepper":{"type":"http","url":"${MCP_URL}"}}}\``,
    skill: `\`npx skills add ${REPO} -a github-copilot\``,
  },
  {
    agent: 'Cursor',
    mcp: `In \`.cursor/mcp.json\`: \`{"mcpServers":{"mermaid-stepper":{"url":"${MCP_URL}"}}}\`, or open the [link that adds it](${CURSOR_LINK})`,
    skill: `\`npx skills add ${REPO} -a cursor\``,
  },
  {
    agent: 'Windsurf (Devin Desktop)',
    mcp: `In \`mcp_config.json\` (\`~/.codeium/windsurf/\`, or \`~/.config/devin/\` in newer versions): \`{"mcpServers":{"mermaid-stepper":{"serverUrl":"${MCP_URL}"}}}\``,
    skill: `\`npx skills add ${REPO} -a windsurf\``,
  },
  {
    agent: 'OpenCode',
    mcp: `\`opencode mcp add mermaid-stepper --url ${MCP_URL}\``,
    skill: `\`npx skills add ${REPO} -a opencode\``,
  },
  {
    agent: 'Claude Desktop, claude.ai',
    mcp: `Customize, Connectors, Add custom connector; give the address ${MCP_URL}`,
    skill: 'Zip the `skills/mermaid-stepper` folder; Customize, Skills, upload the zip',
  },
  {
    agent: 'ChatGPT',
    mcp: `Plugins page, Add custom MCP server; give the address ${MCP_URL} and choose no authentication`,
    skill: '—',
  },
  {
    agent: 'Any other agent',
    mcp: `A client that takes the address of a Streamable HTTP server: ${MCP_URL}`,
    skill: `\`npx skills add ${REPO}\` asks which agents to install for; or copy \`skills/mermaid-stepper\` to \`~/.agents/skills/\``,
  },
];

export function mcpTable(): string[] {
  return ['| Agent | Add the MCP server |', '|---|---|', ...AGENT_ROWS.map((r) => `| ${r.agent} | ${r.mcp} |`)];
}

export function skillTable(): string[] {
  return ['| Agent | Install the skill |', '|---|---|', ...AGENT_ROWS.filter((r) => r.skill !== '—').map((r) => `| ${r.agent} | ${r.skill} |`)];
}
