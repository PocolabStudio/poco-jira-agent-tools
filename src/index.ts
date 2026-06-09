#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool
} from "@modelcontextprotocol/sdk/types.js";
import { runInstall } from "./installer.js";
import { JiraClient, loadConfig } from "./jira.js";

const tools: Tool[] = [
  {
    name: "jira_create_issue",
    description: "Create a Jira issue in a local Jira Server/Data Center instance. Prefer local Chinese issue type names such as 任务, 故事, 故障.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectKey: { type: "string", description: "Project key, for example ENG." },
        projectId: { type: "string", description: "Project id. Use instead of projectKey when needed." },
        issueTypeName: { type: "string", description: "Issue type name, for example Bug or Task." },
        issueTypeId: { type: "string", description: "Issue type id. Use instead of issueTypeName when needed." },
        summary: { type: "string" },
        description: { type: "string" },
        priorityName: { type: "string", description: "Priority name, for example High." },
        assigneeName: { type: "string", description: "Jira username for Jira Server 7.x assignee fields." },
        labels: { type: "array", items: { type: "string" } },
        components: { type: "array", items: { type: "string" } },
        fields: {
          type: "object",
          description: "Extra raw Jira fields, such as customfield_10010.",
          additionalProperties: true
        },
        update: {
          type: "object",
          description: "Optional raw Jira update block.",
          additionalProperties: true
        }
      },
      required: ["summary"]
    }
  },
  {
    name: "jira_get_issue",
    description: "Get a Jira issue by key. Field aliases supported: sprint, storyPoint, startTime, endTime. storyPoint is measured in days.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        issueKey: { type: "string", description: "Issue key, for example ENG-123." },
        fields: { type: "array", items: { type: "string" } },
        expand: { type: "array", items: { type: "string" } }
      },
      required: ["issueKey"]
    }
  },
  {
    name: "jira_update_issue",
    description: "Update a Jira issue by key. Use fields for direct field replacement and update for Jira update operations. Field aliases supported: sprint, storyPoint, startTime, endTime.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        issueKey: { type: "string", description: "Issue key, for example STUD-123." },
        fields: {
          type: "object",
          description: "Fields to set directly. Supports aliases sprint, storyPoint, startTime, endTime.",
          additionalProperties: true
        },
        update: {
          type: "object",
          description: "Raw Jira update block for operations such as set, add, or remove.",
          additionalProperties: true
        }
      },
      required: ["issueKey"]
    }
  },
  {
    name: "jira_search_issues",
    description: "Search Jira issues with JQL. Field aliases supported: sprint, storyPoint, startTime, endTime. storyPoint is measured in days.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        jql: { type: "string", description: "Jira Query Language expression." },
        fields: { type: "array", items: { type: "string" } },
        startAt: { type: "number", minimum: 0 },
        maxResults: { type: "number", minimum: 1, maximum: 100 },
        expand: { type: "array", items: { type: "string" } },
        validateQuery: { type: "boolean" }
      },
      required: ["jql"]
    }
  },
  {
    name: "jira_get_create_meta",
    description: "Get Jira create metadata for projects, issue types, and fields. Local issue type names are usually Chinese, for example 任务, 故事, 故障.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        projectKeys: { type: "array", items: { type: "string" } },
        projectIds: { type: "array", items: { type: "string" } },
        issueTypeNames: { type: "array", items: { type: "string" } },
        issueTypeIds: { type: "array", items: { type: "string" } },
        expand: {
          type: "array",
          items: { type: "string" },
          description: "Defaults to projects.issuetypes.fields."
        }
      }
    }
  },
  {
    name: "jira_create_issue_link",
    description: "Create a Jira issue link. Use after splitting a 故事 into 任务 issues; default link type is Relates.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        inwardIssueKey: {
          type: "string",
          description: "The inward/source issue key, for example the original story key."
        },
        outwardIssueKey: {
          type: "string",
          description: "The outward/target issue key, for example the newly created task key."
        },
        typeName: {
          type: "string",
          description: "Jira issue link type name. Defaults to Relates."
        },
        comment: {
          type: "string",
          description: "Optional link comment."
        }
      },
      required: ["inwardIssueKey", "outwardIssueKey"]
    }
  }
];

async function runMcpServer(): Promise<void> {
  const server = new Server(
    {
      name: "poco-jira",
      version: "0.1.0"
    },
    {
      capabilities: {
        tools: {}
      }
    }
  );

  const jira = new JiraClient(loadConfig());

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      const result = await callTool(jira, request.params.name, request.params.arguments ?? {});
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2)
          }
        ]
      };
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: error instanceof Error ? error.message : String(error)
          }
        ]
      };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function callTool(jira: JiraClient, name: string, args: unknown): Promise<unknown> {
  switch (name) {
    case "jira_create_issue":
      return jira.createIssue(args as never);
    case "jira_get_issue":
      return jira.getIssue(args as never);
    case "jira_update_issue":
      return jira.updateIssue(args as never);
    case "jira_search_issues":
      return jira.searchIssues(args as never);
    case "jira_get_create_meta":
      return jira.getCreateMeta(args as never);
    case "jira_create_issue_link":
      return jira.createIssueLink(args as never);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

const command = process.argv[2] ?? "mcp";
if (command === "install") {
  await runInstall(process.argv.slice(3));
} else if (command === "mcp" || command === "serve") {
  await runMcpServer();
} else if (command === "help" || command === "--help" || command === "-h") {
  console.log("Usage: jira-agent-tools install [--client claude|cursor|codex|all] [--install-skills|--skip-skills]");
  console.log("       jira-agent-tools mcp");
} else {
  console.error(`Unknown command: ${command}`);
  process.exit(1);
}
