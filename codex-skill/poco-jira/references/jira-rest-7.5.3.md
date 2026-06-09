# Jira REST 7.5.3 Reference

Base path:

```text
/rest/api/2
```

Common endpoints used by this skill:

```text
GET  /issue/{issueIdOrKey}
POST /issue
PUT  /issue/{issueIdOrKey}
POST /search
GET  /issue/createmeta
```

Known local Jira fields:

```text
Sprint: customfield_10004
Story Point: customfield_10006 (unit: days)
Start time / 启动时间: customfield_10100
End time / 结束时间: customfield_10101
```

The MCP server accepts field aliases `sprint`, `storyPoint`, `startTime`, and `endTime` and expands them to those ids.

Story Point values are measured in days. For example, `0.5` means half a day and `2` means two days.

Known local issue type names:

```text
任务
故事
故障
```

Prefer these Chinese issue type names in JQL and create issue requests. For example, use `issuetype = 任务`, not `issuetype = Task`.

Issue links:

```text
POST /issueLink
```

Use this after splitting a story into tasks. Default to link type `Relates`; put the source story in `inwardIssue` and the new task in `outwardIssue`.

Story splitting rule:

- Source issue type: `故事`
- Created issue type: `任务`
- Inherit assignee, priority, sprint, and components from the source story unless the user overrides them.
- Prefer setting `startTime` and `endTime` on created tasks.
- Story Point values are days, so use them when estimating task schedules.
- Without explicit overtime, avoid weekends and China public holidays.

Create issue body shape:

```json
{
  "fields": {
    "project": { "key": "ENG" },
    "issuetype": { "name": "Task" },
    "summary": "Short issue title",
    "description": "Plain Jira wiki-rendered text",
    "priority": { "name": "High" },
    "assignee": { "name": "jdoe" },
    "labels": ["agent-created"]
  }
}
```

Search body shape:

```json
{
  "jql": "project = ENG AND statusCategory != Done ORDER BY updated DESC",
  "fields": ["summary", "status", "assignee", "updated"],
  "startAt": 0,
  "maxResults": 25
}
```

Update issue body shape:

```json
{
  "fields": {
    "summary": "Updated title",
    "priority": { "name": "Medium" },
    "assignee": { "name": "stormhawk" },
    "customfield_10006": 0.5,
    "customfield_10100": "2026-06-09T09:00:00.000+0800",
    "customfield_10101": "2026-06-09T13:00:00.000+0800"
  }
}
```

The MCP server accepts aliases in update `fields`, so `storyPoint`, `startTime`, `endTime`, and `sprint` can be used instead of custom field ids.

For array-like Jira operations, use the raw update block:

```json
{
  "update": {
    "labels": [{ "add": "agent-updated" }]
  }
}
```

Status changes require Jira workflow transitions and should not be treated as ordinary field updates.

Use `jira_get_create_meta` for required fields and custom field ids before creating issues in projects with strict workflows.
