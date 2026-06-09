import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const packageName = "@pocolab/jira-agent-tools";
export const skillName = "poco-jira";
export const defaultJiraBaseUrl = "http://192.168.1.182:8080";

export function userConfigDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.JIRA_AGENT_TOOLS_HOME ?? join(homedir(), ".jira-agent-tools");
}

export function userEnvPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(userConfigDir(env), ".env");
}

export function packageRootDir(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..");
}

export function bundledSkillDir(): string {
  return join(packageRootDir(), "codex-skill", skillName);
}

export function loadDotEnvFiles(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const candidates = [
    join(packageRootDir(), ".env"),
    join(process.cwd(), ".env"),
    userEnvPath(env),
    env.JIRA_AGENT_TOOLS_ENV
  ].filter((value): value is string => Boolean(value));

  const values: NodeJS.ProcessEnv = {};
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    Object.assign(values, parseDotEnv(readFileSync(filePath, "utf8")));
  }
  return values;
}

export function writeUserEnv(values: Record<string, string>, env: NodeJS.ProcessEnv = process.env): string {
  const configDir = userConfigDir(env);
  mkdirSync(configDir, { recursive: true, mode: 0o700 });
  const filePath = userEnvPath(env);
  const content = Object.entries(values)
    .map(([key, value]) => `${key}=${quoteEnvValue(value)}`)
    .join("\n") + "\n";
  writeFileSync(filePath, content, { mode: 0o600 });
  return filePath;
}

export function parseDotEnv(text: string): NodeJS.ProcessEnv {
  const values: NodeJS.ProcessEnv = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    values[match[1]] = unquoteEnvValue(match[2].trim());
  }
  return values;
}

function quoteEnvValue(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function unquoteEnvValue(value: string): string {
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/'\\''/g, "'");
  }
  if (value.startsWith("\"") && value.endsWith("\"")) {
    return value.slice(1, -1);
  }
  return value;
}
