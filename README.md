# Jira Agent Tools

Universal MCP server for managing the company's local Jira Server from Claude, Cursor, Codex, and other MCP-capable agent clients.

The integration has two layers:

- MCP server: the shared tool layer used by Claude, Cursor, Codex, and other clients.
- Agent skill: bundled Jira rules copied into Codex, Cursor, and Claude Code skill directories during setup.

## Quick Start From Git

After cloning this repository, run:

```bash
npm install
npm run setup
```

`npm run setup` builds the MCP server and starts the interactive installer.

The installer asks for:

- Jira base URL, defaulting to `http://192.168.1.182:8080`
- Jira username
- Jira password
- Whether to install the bundled `poco-jira` skill into Codex, Cursor, and Claude Code

When rerun, the installer uses existing `.env` values as defaults. Password input is masked with `*`; press Enter at the password prompt to keep the saved password.

Credentials are saved locally at:

```text
~/.jira-agent-tools/.env
```

The file is created with `0600` permissions.

If the user agrees to install skills, setup copies the bundled skill to:

```text
~/.codex/skills/poco-jira
~/.cursor/skills/poco-jira
~/.claude/skills/poco-jira
```

Setup asks for skill installation once, then installs all three. Existing skill copies are replaced after the user has agreed to install skills.

## Configure MCP Clients

At the end of setup, the installer prints config snippets for the current local repository copy.

Before this package is published, use the local command it prints, for example:

```bash
node /absolute/path/to/jira-agent-tools/dist/index.js mcp
```

Codex TOML example:

```toml
[mcp_servers.poco-jira]
command = "node"
args = ["/absolute/path/to/jira-agent-tools/dist/index.js", "mcp"]
```

Claude and Cursor JSON example:

```json
{
  "mcpServers": {
    "poco-jira": {
      "command": "node",
      "args": ["/absolute/path/to/jira-agent-tools/dist/index.js", "mcp"]
    }
  }
}
```

After changing MCP config or rebuilding this tool, restart the agent client or refresh the MCP server connection so the latest tool schema is loaded.

## Published Package Install

After publishing this package to an internal npm registry, users can install with:

```bash
npx -y @pocolab/jira-agent-tools install
```

The MCP command then becomes:

```bash
npx -y @pocolab/jira-agent-tools mcp
```

Published Codex TOML:

```toml
[mcp_servers.poco-jira]
command = "npx"
args = ["-y", "@pocolab/jira-agent-tools", "mcp"]
```

Published Claude and Cursor JSON:

```json
{
  "mcpServers": {
    "poco-jira": {
      "command": "npx",
      "args": ["-y", "@pocolab/jira-agent-tools", "mcp"]
    }
  }
}
```

For scripted internal rollout:

```bash
npx -y @pocolab/jira-agent-tools install --install-skills
```

To skip skill installation:

```bash
npx -y @pocolab/jira-agent-tools install --skip-skills
```

## Proxy Setup

If npm needs the local proxy:

```bash
export https_proxy=http://127.0.0.1:7897 http_proxy=http://127.0.0.1:7897 all_proxy=socks5://127.0.0.1:7897
npm install
npm run setup
```

## Tools

- `jira_create_issue`: create an issue with standard Jira Server 7.x fields plus raw custom fields.
- `jira_get_issue`: fetch an issue by key.
- `jira_update_issue`: update issue fields by key.
- `jira_search_issues`: search issues with JQL.
- `jira_get_create_meta`: inspect creatable projects, issue types, and fields.
- `jira_create_issue_link`: create a Jira issue link, used when splitting stories into tasks.

## Built-In Jira Rules

- Sprint: `customfield_10004`
- Story Point: `customfield_10006` (unit: days)
- Start time / `启动时间`: `customfield_10100`
- End time / `结束时间`: `customfield_10101`
- Field aliases accepted by get/search/update/create fields: `sprint`, `storyPoint`, `storyPoints`, `startTime`, `startDate`, `endTime`, `endDate`.
- Jira Server 7.x assignees use `name`, for example `stormhawk`.
- Local issue type names are Chinese. Prefer `任务`, `故事`, and `故障` in JQL and issue creation instead of English names like `Task`, `Story`, or `Bug`.
- When splitting `故事` into `任务`, inherit assignee, priority, sprint, and components from the story, then link each created task back to the story with `jira_create_issue_link`.
- Created tasks should preferably include `startTime` and `endTime`. If the user does not specify them, estimate from Story Point days and avoid weekends plus China public holidays unless overtime is explicitly requested.

## Verify

After setup and MCP client restart, ask the agent:

```text
Use poco-jira to find my unresolved Jira issues and include sprint and story point.
```

If a newly added tool does not appear, rebuild and restart the MCP client connection:

```bash
npm run build
```

Then restart Codex, Cursor, or Claude Code.

## Example Prompts

```text
Find my unresolved Jira issues and include sprint and story point.
```

```text
Create a STUD task called "接入日志告警" with priority Medium.
```

```text
Which stormhawk issues have no Story Point?
```

```text
Split STUD-123 into implementation tasks, inherit the story context, and link the created tasks back to the story.
```

## Jira API Compatibility

Targets Jira REST API 7.5.3 under `/rest/api/2`, especially `POST /issue`, `GET /issue/{issueIdOrKey}`, `PUT /issue/{issueIdOrKey}`, `POST /search`, `GET /issue/createmeta`, and `POST /issueLink`.
