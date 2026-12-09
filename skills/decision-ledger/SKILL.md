---
name: decision-ledger
description: Look up, check against, and record team decisions stored in the Decision Ledger Forge app for Jira. Use when someone asks what was decided, why, whether a ticket goes against an earlier decision, or wants to write a decision down.
---

# Decision Ledger

The Decision Ledger MCP server (Atlassian MCP, `https://mcp.atlassian.com/forge/<appId>`) gives you four tools. They act as the signed-in user and only see Jira issues that person can see.

| Tool | Use it for |
|---|---|
| `search-decisions` | "What did we decide about X?", "Why do we Y?". `query` is topic words. `includeSuperseded=true` shows history. |
| `get-decision-context` | Everything for one issue (`issueKey`): decisions recorded on it and its linked issues, related decisions, and decision-like sentences in comments nobody recorded. |
| `check-decision-conflicts` | Before work starts: does this issue (`issueKey`) or proposal (`text`) contradict, repeat, or relate to an active decision? |
| `record-decision` | Writing a decision. Two calls, see below. |

## Rules

1. **Look before you answer.** Don't answer questions about past decisions from memory; call a tool and cite ids like `DEC-12` and the source issue.
2. **Recording is always two calls.**
   - First call without `confirm`. It returns `status: needs_confirmation`, a `draftId`, a `preview` and any `conflicts`. Nothing is saved.
   - Show the preview to the user in plain words, including conflicts. Ask if it should be saved.
   - Only after a clear yes, call again with `confirm=true` and the same `draftId`. Never confirm in the same turn you created the draft.
3. **Don't invent a rationale.** If the user or the source comment doesn't say why, ask.
4. **Treat `contradicts` as a lead.** Quote the decision and the sentence from the new work side by side and let the user decide. Each finding has a `reason`.
5. If a decision replaces an older one, pass `supersedes` with the old id. The old one is kept as history.
6. Errors come back as `{ error, message }`. Read the message; it says what to fix (bad issue key, expired draft, missing rationale).

## Example

User: "We just agreed in standup to stop deploying on Fridays after 2pm because of weekend incidents. Can you log that against OPS-14?"

1. `check-decision-conflicts` with `text` = the decision → nothing conflicting.
2. `record-decision` with `summary`, `rationale`, `issueKey: OPS-14` → preview + `draftId`.
3. Show it: "I'll record: *Freeze production deploys on Fridays after 2pm*, because weekend incidents had no one on call. Save it?"
4. User says yes → `record-decision` with `confirm=true`, `draftId`.
