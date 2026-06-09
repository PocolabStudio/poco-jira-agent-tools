import { loadDotEnvFiles } from "./config.js";

export type JsonObject = Record<string, unknown>;

export interface JiraConfig {
  baseUrl: string;
  apiVersion: string;
  authHeader: string;
  insecureTls: boolean;
  fields: {
    sprint: string;
    storyPoint: string;
    startTime: string;
    endTime: string;
  };
}

const LOCAL_JIRA_FIELDS = {
  sprint: "customfield_10004",
  storyPoint: "customfield_10006",
  startTime: "customfield_10100",
  endTime: "customfield_10101"
} as const;

export interface CreateIssueInput {
  projectKey?: string;
  projectId?: string;
  issueTypeName?: string;
  issueTypeId?: string;
  summary: string;
  description?: string;
  priorityName?: string;
  assigneeName?: string;
  labels?: string[];
  components?: string[];
  fields?: JsonObject;
  update?: JsonObject;
}

export interface SearchIssuesInput {
  jql: string;
  fields?: string[];
  startAt?: number;
  maxResults?: number;
  expand?: string[];
  validateQuery?: boolean;
}

export interface GetIssueInput {
  issueKey: string;
  fields?: string[];
  expand?: string[];
}

export interface UpdateIssueInput {
  issueKey: string;
  fields?: JsonObject;
  update?: JsonObject;
}

export interface CreateMetaInput {
  projectKeys?: string[];
  projectIds?: string[];
  issueTypeNames?: string[];
  issueTypeIds?: string[];
  expand?: string[];
}

export interface CreateIssueLinkInput {
  inwardIssueKey: string;
  outwardIssueKey: string;
  typeName?: string;
  comment?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): JiraConfig {
  const mergedEnv = { ...loadDotEnvFiles(env), ...env };
  const baseUrl = requiredEnv(mergedEnv, "JIRA_BASE_URL").replace(/\/+$/, "");
  const apiVersion = mergedEnv.JIRA_REST_API_VERSION ?? "2";
  const authType = (mergedEnv.JIRA_AUTH_TYPE ?? "basic").toLowerCase();
  const insecureTls = truthy(mergedEnv.JIRA_INSECURE_TLS);
  const fields = { ...LOCAL_JIRA_FIELDS };

  if (insecureTls) {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  }

  let authHeader: string;
  if (authType === "basic") {
    const username = requiredEnv(mergedEnv, "JIRA_USERNAME");
    const password = mergedEnv.JIRA_PASSWORD ?? mergedEnv.JIRA_API_TOKEN;
    if (!password) {
      throw new Error("Set JIRA_PASSWORD or JIRA_API_TOKEN for basic auth.");
    }
    authHeader = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
  } else if (authType === "bearer") {
    const token = mergedEnv.JIRA_BEARER_TOKEN ?? mergedEnv.JIRA_API_TOKEN;
    if (!token) {
      throw new Error("Set JIRA_BEARER_TOKEN or JIRA_API_TOKEN for bearer auth.");
    }
    authHeader = `Bearer ${token}`;
  } else {
    throw new Error("JIRA_AUTH_TYPE must be basic or bearer.");
  }

  return { baseUrl, apiVersion, authHeader, insecureTls, fields };
}

export class JiraClient {
  constructor(private readonly config: JiraConfig) {}

  async createIssue(input: CreateIssueInput): Promise<unknown> {
    assertObject(input, "input");
    assertNonEmptyString(input.summary, "summary");
    if (!input.projectKey && !input.projectId) {
      throw new Error("Set projectKey or projectId.");
    }
    if (!input.issueTypeName && !input.issueTypeId) {
      throw new Error("Set issueTypeName or issueTypeId.");
    }

    const fields: JsonObject = this.expandFieldObjectAliases(input.fields ?? {});
    fields.project = input.projectId ? { id: input.projectId } : { key: input.projectKey };
    fields.issuetype = input.issueTypeId ? { id: input.issueTypeId } : { name: input.issueTypeName };
    fields.summary = input.summary;

    if (input.description !== undefined) fields.description = input.description;
    if (input.priorityName !== undefined) fields.priority = { name: input.priorityName };
    if (input.assigneeName !== undefined) fields.assignee = { name: input.assigneeName };
    if (input.labels !== undefined) fields.labels = input.labels;
    if (input.components !== undefined) {
      fields.components = input.components.map((name) => ({ name }));
    }

    const result = await this.request("POST", "/issue", {
      fields,
      ...(input.update ? { update: input.update } : {})
    });

    if (isRecord(result) && typeof result.key === "string") {
      return {
        ...result,
        browseUrl: `${this.config.baseUrl}/browse/${encodeURIComponent(result.key)}`
      };
    }

    return result;
  }

  async getIssue(input: GetIssueInput): Promise<unknown> {
    assertObject(input, "input");
    assertNonEmptyString(input.issueKey, "issueKey");
    return this.request("GET", `/issue/${encodeURIComponent(input.issueKey)}`, undefined, {
      fields: this.expandFieldAliases(input.fields)?.join(","),
      expand: input.expand?.join(",")
    });
  }

  async updateIssue(input: UpdateIssueInput): Promise<unknown> {
    assertObject(input, "input");
    assertNonEmptyString(input.issueKey, "issueKey");
    const fields = input.fields ? this.expandFieldObjectAliases(input.fields) : undefined;
    if (!fields && !input.update) {
      throw new Error("Set fields or update.");
    }

    await this.request(
      "PUT",
      `/issue/${encodeURIComponent(input.issueKey)}`,
      {
        ...(fields ? { fields } : {}),
        ...(input.update ? { update: input.update } : {})
      }
    );

    return {
      key: input.issueKey,
      browseUrl: `${this.config.baseUrl}/browse/${encodeURIComponent(input.issueKey)}`,
      updated: true
    };
  }

  async searchIssues(input: SearchIssuesInput): Promise<unknown> {
    assertObject(input, "input");
    assertNonEmptyString(input.jql, "jql");
    return this.request("POST", "/search", {
      jql: input.jql,
      fields: this.expandFieldAliases(input.fields),
      startAt: input.startAt ?? 0,
      maxResults: input.maxResults ?? 25,
      expand: input.expand,
      validateQuery: input.validateQuery
    });
  }

  async getCreateMeta(input: CreateMetaInput = {}): Promise<unknown> {
    assertObject(input, "input");
    return this.request("GET", "/issue/createmeta", undefined, {
      projectKeys: input.projectKeys?.join(","),
      projectIds: input.projectIds?.join(","),
      issuetypeNames: input.issueTypeNames?.join(","),
      issuetypeIds: input.issueTypeIds?.join(","),
      expand: (input.expand ?? ["projects.issuetypes.fields"]).join(",")
    });
  }

  async createIssueLink(input: CreateIssueLinkInput): Promise<unknown> {
    assertObject(input, "input");
    assertNonEmptyString(input.inwardIssueKey, "inwardIssueKey");
    assertNonEmptyString(input.outwardIssueKey, "outwardIssueKey");

    return this.request("POST", "/issueLink", {
      type: { name: input.typeName ?? "Relates" },
      inwardIssue: { key: input.inwardIssueKey },
      outwardIssue: { key: input.outwardIssueKey },
      ...(input.comment ? { comment: { body: input.comment } } : {})
    });
  }

  private expandFieldAliases(fields: string[] | undefined): string[] | undefined {
    if (!fields) return undefined;
    return fields.map((field) => this.expandFieldAlias(field));
  }

  private expandFieldObjectAliases(fields: JsonObject): JsonObject {
    return Object.fromEntries(
      Object.entries(fields).map(([field, value]) => [this.expandFieldAlias(field), value])
    );
  }

  private expandFieldAlias(field: string): string {
    if (field === "sprint") return this.config.fields.sprint;
    if (field === "storyPoint" || field === "storyPoints") return this.config.fields.storyPoint;
    if (field === "startTime" || field === "startDate") return this.config.fields.startTime;
    if (field === "endTime" || field === "endDate") return this.config.fields.endTime;
    return field;
  }

  private async request(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
    query?: Record<string, string | undefined>
  ): Promise<unknown> {
    const url = new URL(`${this.config.baseUrl}/rest/api/${this.config.apiVersion}${path}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== "") {
        url.searchParams.set(key, value);
      }
    }

    const response = await fetch(url, {
      method,
      headers: {
        Authorization: this.config.authHeader,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    const text = await response.text();
    const payload = parseResponseBody(text);

    if (!response.ok) {
      throw new Error(
        JSON.stringify(
          {
            status: response.status,
            statusText: response.statusText,
            url: url.toString(),
            body: payload
          },
          null,
          2
        )
      );
    }

    return payload;
  }
}

function requiredEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function truthy(value: string | undefined): boolean {
  return value === "1" || value?.toLowerCase() === "true" || value?.toLowerCase() === "yes";
}

function parseResponseBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function assertObject(value: unknown, name: string): asserts value is object {
  if (!isRecord(value)) {
    throw new Error(`${name} must be an object.`);
  }
}

function assertNonEmptyString(value: unknown, name: string): asserts value is string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} must be a non-empty string.`);
  }
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
