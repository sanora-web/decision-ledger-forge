# Testing Decision Ledger

This takes about 10 minutes. You need admin rights on a Jira Cloud site with Rovo turned on.

## 1. Install

1. Open the installation link from the Devpost submission.
2. Pick your site and **Jira**, then approve the permissions. The app asks for:
   - `read:jira-work` to read issues and comments
   - `write:jira-work` to leave a short "Recorded in Decision Ledger as DEC-n" comment when you save a decision
   - `storage:app` to store the ledger in Forge storage
3. Wait for the "installed" message. No other configuration is needed for the panel, the project page or the Rovo agent.

## 2. Load example decisions (optional, 10 seconds)

Open any Jira project, then **Apps → Decision Ledger** in the project sidebar. On a fresh install the ledger is empty, and you'll see a button **Add four example decisions**. They cover feature flags, Postgres for reporting, a Friday deploy freeze, and REST for the mobile API.

You can skip this and record your own, but the steps below assume the examples are there.

## 3. Issue panel

1. Create an issue in the same project, for example:
   - Summary: `Migrate the reporting service to MongoDB`
   - Description: `Reporting queries are slow. Move the reporting data off Postgres and use MongoDB so the schema can change freely.`
2. Open the issue and click the **Decisions** panel button (under the issue title, next to the other app buttons).
3. You should see a warning that the issue touches an earlier decision, with **DEC-2** marked *May contradict* and the reason "Proposes "MongoDB", which DEC-2 considered and did not pick."
4. Add a comment to the issue: `Decision: run the slow reports from a read replica because it fixes the timeouts without a migration`
5. Click **Refresh** in the panel. The sentence shows up under *Found in comments, not in the ledger yet*.
6. Click **Add to ledger**, then **Preview**. Nothing is saved yet; you see the decision and any overlapping ones. Click **Save to ledger**. The panel shows it under *Decided here*, and a comment pointing to the new id appears on the issue.
7. To try superseding, click **Replace with a new decision** on any card, fill in the form, preview and save. The old card now reads *Superseded* and shows what replaced it.

## 4. Rovo agent

1. Open Rovo chat (top bar **Ask Rovo**, or the Rovo button on the issue).
2. Pick the agent **Decision Historian** (agent selector → browse agents).
3. Try:
   - `Why did we decide to keep Postgres for reporting?`
   - On the MongoDB issue: `Does this ticket go against any earlier decision?`
   - `Record a decision: we freeze deploys during the last two days of a sprint, because QA needs a stable build`

   For the last one the agent should show you a preview and ask before saving. Say yes and it saves; say no and nothing is written.

## 5. Connect from an MCP client (optional)

What we verified (2026-12-12, Forge demo site):
- External MCP: the official MCP Python SDK client completed the OAuth 2.1 consent, listed all four tools, and ran `search-decisions` ("database" → DEC-2) and `check-decision-conflicts` ("Migrate the reporting service to MongoDB" → `possible_conflict`, contradicts DEC-2).
- Rovo: the app's own **Decision Historian** agent (section 4).
- Not tested: a Rovo Studio custom agent using the tools, and clients other than the Python SDK.

Steps:
1. A site admin goes to Atlassian Administration → **Apps → Sites → your site → Connected apps → Decision Ledger** → app details and clicks **Enable tools** ("Expose tools to MCP-compatible apps"). It is off by default and set per site; there are no per-tool checkboxes.
2. Add `https://mcp.atlassian.com/forge/542e5c77-8370-47bf-b014-6c74907a285c` to your client as a remote MCP server.
3. Approve the OAuth screen and pick your site. Then ask, for example, "search the decision ledger for database".

If the first tool call answers "User consent required", open Rovo chat once, ask **Decision Historian** a question, and call the tool again (reported by other developers on the Atlassian community).

To try it without a client app, `scripts/mcp_smoke_wait.py` (Python, `pip install mcp`) starts a localhost callback on port 8765, prints the authorization URL into a file, waits for you to approve in a browser, then lists the tools and runs the two calls above.

Rovo Studio route (documented by Atlassian, not tested by us): create a custom agent, **Tools → Add tools → Connected apps → Decision Ledger**.

`skills/decision-ledger/SKILL.md` in the repository can be dropped into a client that supports skill files, so the agent knows to preview before it writes.

## What to expect when it doesn't find anything

If an issue has nothing in common with the ledger, the panel just shows *Nothing recorded on this issue yet* and the record button. That's expected: the check only flags overlap it can explain.

## Known limits

- Only English text is analysed. Only Jira descriptions and comments are read (no Confluence yet).
- Matching is based on wording, so it can miss a contradiction phrased very differently.
- `rovo:mcp` and external MCP access are Preview features in Forge.
