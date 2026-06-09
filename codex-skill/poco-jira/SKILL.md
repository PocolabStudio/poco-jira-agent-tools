---
name: poco-jira
description: Use this skill when the user wants to create, query, inspect, or summarize Jira issues in the company's local Jira Server/Data Center instance through the poco-jira MCP server.
---

# Local Jira

Use the `poco-jira` MCP server for Jira work. Prefer MCP tools over shell scripts or ad hoc HTTP calls.

## Workflow

1. For creating issues, call `jira_get_create_meta` first when the project key, issue type, required custom fields, or field names are uncertain.
2. Create issues with `jira_create_issue`.
3. Query issues with `jira_search_issues` using JQL.
4. Inspect a specific issue with `jira_get_issue`.
5. Update issue fields with `jira_update_issue`.
6. Link related issues with `jira_create_issue_link`.

## Tool Notes

- Local Jira field rules:
  - Sprint is `customfield_10004`.
  - Story Point is `customfield_10006`; its unit is days.
  - Start time, named `启动时间` in Jira, is `customfield_10100`.
  - End time, named `结束时间` in Jira, is `customfield_10101`.
- Local Jira issue type names are Chinese. Prefer querying and creating issues with Chinese names such as `任务`, `故事`, and `故障`; avoid English names like `Task`, `Story`, or `Bug` unless metadata proves they exist.
- Use `projectKey` and `issueTypeName` when possible; fall back to ids if Jira metadata requires it.
- Jira Server 7.x often uses `assignee.name` rather than Atlassian account ids.
- Put custom fields in `fields`, for example `{ "customfield_10010": "value" }`.
- Common fields are already configured. Use field aliases `sprint`, `storyPoint`, `startTime`, and `endTime` instead of re-querying Jira fields.
- When showing or asking about Story Point values, treat them as days. For example, `0.5` means half a day and `2` means two days.
- When updating an issue:
  - Fetch the issue first with `jira_get_issue` unless the current values are already known.
  - Use `jira_update_issue` with `fields` for direct replacements, such as `summary`, `description`, `priority`, `assignee`, `components`, `sprint`, `storyPoint`, `startTime`, or `endTime`.
  - Use common field aliases in `fields`: `sprint`, `storyPoint`, `startTime`, and `endTime`.
  - For assignee, use Jira Server username shape: `{ "assignee": { "name": "stormhawk" } }`.
  - For priority, use `{ "priority": { "name": "Medium" } }`.
  - For components, use `{ "components": [{ "name": "API" }] }`.
  - For Story Point, set a number of days, for example `{ "storyPoint": 0.5 }`.
  - For start/end time, use Jira datetime strings accepted by the server, preferably ISO-like values with timezone.
  - Use the raw `update` block only for Jira operations such as add/remove/set on array-like fields.
  - Only update fields the user asked to change; avoid overwriting unrelated fields.
  - Do not guess workflow status transitions. If the user asks to change status and no transition tool is available, explain that status changes require Jira workflow transitions.
- When splitting a `故事` issue into `任务` issues:
  - First fetch the source story with fields `assignee`, `priority`, `components`, `sprint`, `storyPoint`, `startTime`, and `endTime`.
  - Create each task with `issueTypeName: "任务"`.
  - Inherit the story's assignee, priority, sprint, and components unless the user says otherwise.
  - After creating each task, call `jira_create_issue_link` to link the story and task. Use link type `Relates` unless the user asks for a different link type. Put the story as `inwardIssueKey` and the new task as `outwardIssueKey`.
  - Tasks should preferably have `startTime` and `endTime`. If the user does not provide them, ask for them or estimate them from the user's scheduling guidance and Story Point days.
  - If the user did not explicitly mention overtime, estimate task dates on working days only: avoid weekends and known China public holidays.
- Keep JQL explicit and bounded with `maxResults` unless the user asks for a broad report.
- Never expose Jira credentials in the chat output.

## Reference

Read `references/jira-rest-7.5.3.md` when you need endpoint details or request examples.
