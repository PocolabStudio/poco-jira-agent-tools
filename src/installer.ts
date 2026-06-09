import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import {
  bundledSkillDir,
  defaultJiraBaseUrl,
  loadDotEnvFiles,
  packageName,
  skillName,
  userEnvPath,
  writeUserEnv
} from "./config.js";

interface InstallOptions {
  baseUrl?: string;
  username?: string;
  password?: string;
  authType?: string;
  client?: string;
  installSkills?: boolean;
  skipSkills?: boolean;
}

export async function runInstall(argv: string[]): Promise<void> {
  const options = parseOptions(argv);
  const savedConfig = { ...loadDotEnvFiles(), ...process.env };
  const rl = createInterface({ input, output });

  try {
    const baseUrl = options.baseUrl ?? await ask(
      rl,
      "Jira base URL",
      savedConfig.JIRA_BASE_URL ?? defaultJiraBaseUrl
    );
    const authType = options.authType ?? savedConfig.JIRA_AUTH_TYPE ?? "basic";
    const username = options.username ?? await ask(rl, "Jira username", savedConfig.JIRA_USERNAME);
    const savedPassword = savedConfig.JIRA_PASSWORD ?? savedConfig.JIRA_API_TOKEN;
    const passwordInput = options.password ?? await askHidden(rl, "Jira password", Boolean(savedPassword));
    const password = passwordInput || savedPassword;
    if (!password) {
      throw new Error("Jira password is required.");
    }

    const filePath = writeUserEnv({
      JIRA_BASE_URL: baseUrl,
      JIRA_AUTH_TYPE: authType,
      JIRA_USERNAME: username,
      JIRA_PASSWORD: password,
      JIRA_REST_API_VERSION: savedConfig.JIRA_REST_API_VERSION ?? "2"
    });

    output.write(`\nSaved Jira credentials to ${filePath}\n`);
    output.write("Sprint and Story Point field rules are built into the MCP server.\n\n");
    await maybeInstallSkills(rl, options);
    output.write("\n");
    printClientConfig(options.client ?? "all");
  } finally {
    rl.close();
  }
}

function parseOptions(argv: string[]): InstallOptions {
  const options: InstallOptions = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = argv[index + 1];
    if (arg === "--base-url" && next) options.baseUrl = argv[++index];
    else if (arg === "--username" && next) options.username = argv[++index];
    else if (arg === "--password" && next) options.password = argv[++index];
    else if (arg === "--auth-type" && next) options.authType = argv[++index];
    else if (arg === "--client" && next) options.client = argv[++index];
    else if (arg === "--install-skills") options.installSkills = true;
    else if (arg === "--skip-skills") options.skipSkills = true;
  }
  return options;
}

async function ask(
  rl: ReturnType<typeof createInterface>,
  label: string,
  defaultValue?: string
): Promise<string> {
  const suffix = defaultValue ? ` [${defaultValue}]` : "";
  const value = (await rl.question(`${label}${suffix}: `)).trim();
  const resolved = value || defaultValue;
  if (!resolved) {
    throw new Error(`${label} is required.`);
  }
  return resolved;
}

function askHidden(
  rl: ReturnType<typeof createInterface>,
  label: string,
  hasDefault = false
): Promise<string> {
  const prompt = hasDefault ? `${label} [saved, press Enter to keep]: ` : `${label}: `;
  if (!input.isTTY) {
    const rl = createInterface({ input, output });
    return rl.question(prompt).finally(() => rl.close());
  }

  return new Promise((resolve) => {
    let value = "";
    output.write(prompt);
    rl.pause();
    input.setRawMode(true);
    input.resume();

    const onData = (buffer: Buffer) => {
      for (const char of buffer.toString("utf8")) {
        if (char === "\n" || char === "\r") {
          output.write("\n");
          input.setRawMode(false);
          input.off("data", onData);
          rl.resume();
          resolve(value);
          return;
        }

        if (char === "\u0003") {
          output.write("\n");
          input.setRawMode(false);
          input.off("data", onData);
          rl.resume();
          process.exit(130);
        }

        if (char === "\b" || char === "\u007f") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            output.write("\b \b");
          }
          continue;
        }

        if (char >= " ") {
        value += char;
        output.write("*");
        }
      }
    };

    input.on("data", onData);
  });
}

function printClientConfig(client: string): void {
  const clients = client === "all" ? ["claude", "cursor", "codex"] : [client];
  const localCommand = localMcpCommand();
  for (const item of clients) {
    if (item === "claude" || item === "cursor") {
      output.write(`${title(item)} MCP JSON for this local/unpublished copy:\n`);
      output.write(`${JSON.stringify(jsonMcpConfig(localCommand), null, 2)}\n\n`);
    } else if (item === "codex") {
      output.write("Codex MCP TOML for this local/unpublished copy:\n");
      output.write(tomlMcpConfig(localCommand));
      output.write("\n");
    } else {
      output.write(`Unknown client "${item}". Supported clients: claude, cursor, codex, all.\n\n`);
    }
  }
  output.write("After publishing the package, use this MCP command instead:\n");
  output.write(`npx -y ${packageName} mcp\n\n`);
  output.write(`Credentials path: ${userEnvPath()}\n`);
}

async function maybeInstallSkills(
  rl: ReturnType<typeof createInterface>,
  options: InstallOptions
): Promise<void> {
  if (options.skipSkills) {
    output.write("Skipped agent skill installation.\n");
    return;
  }

  const targets = skillTargets();
  const installAll = options.installSkills || await askYesNo(
    rl,
    "Install the Jira skill into Codex, Cursor, and Claude Code skill directories?",
    true
  );

  if (!installAll) {
    output.write("Skipped agent skill installation.\n");
    return;
  }

  for (const target of targets) {
    installSkill(target.path);
    output.write(`Installed ${target.label} skill to ${target.path}\n`);
  }
}

function installSkill(targetPath: string): void {
  mkdirSync(join(targetPath, ".."), { recursive: true });
  if (existsSync(targetPath)) {
    rmSync(targetPath, { recursive: true, force: true });
  }
  cpSync(bundledSkillDir(), targetPath, { recursive: true });
}

interface SkillTarget {
  label: string;
  path: string;
}

function skillTargets(env: NodeJS.ProcessEnv = process.env): SkillTarget[] {
  return [
    {
      label: "Codex",
      path: env.CODEX_SKILLS_DIR
        ? join(env.CODEX_SKILLS_DIR, skillName)
        : join(homedir(), ".codex", "skills", skillName)
    },
    {
      label: "Cursor",
      path: env.CURSOR_SKILLS_DIR
        ? join(env.CURSOR_SKILLS_DIR, skillName)
        : join(homedir(), ".cursor", "skills", skillName)
    },
    {
      label: "Claude Code",
      path: env.CLAUDE_SKILLS_DIR
        ? join(env.CLAUDE_SKILLS_DIR, skillName)
        : join(homedir(), ".claude", "skills", skillName)
    }
  ];
}

async function askYesNo(
  rl: ReturnType<typeof createInterface>,
  label: string,
  defaultValue: boolean
): Promise<boolean> {
  const suffix = defaultValue ? " [Y/n]" : " [y/N]";
  const value = (await rl.question(`${label}${suffix}: `)).trim().toLowerCase();
  if (!value) return defaultValue;
  return value === "y" || value === "yes";
}

function jsonMcpConfig(commandConfig: CommandConfig): Record<string, unknown> {
  return {
    mcpServers: {
      [skillName]: {
        command: commandConfig.command,
        args: commandConfig.args
      }
    }
  };
}

function tomlMcpConfig(commandConfig: CommandConfig): string {
  return [
    `[mcp_servers.${skillName}]`,
    `command = ${JSON.stringify(commandConfig.command)}`,
    `args = ${JSON.stringify(commandConfig.args)}`,
    ""
  ].join("\n");
}

interface CommandConfig {
  command: string;
  args: string[];
}

function localMcpCommand(): CommandConfig {
  return {
    command: "node",
    args: [resolve(process.argv[1]), "mcp"]
  };
}

function title(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
