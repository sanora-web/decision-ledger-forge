# Decision Ledger

A Forge app for Jira that remembers what your team already decided, and speaks up when a new ticket goes against it.

Most teams make decisions in Jira comments. "Decision: keep Postgres for reporting." "We agreed to put this behind a flag." Three months later someone opens a ticket to migrate reporting to MongoDB, nobody remembers the thread, and the same argument starts again. The reasoning got lost, not the decision.

Decision Ledger keeps those decisions in one place, with the reason, the options that lost, and the issue they came from. It then uses that record in three places:

- **On every Jira issue**, a *Decisions* panel shows what was decided on this issue, picks up decision-like sentences from the comments that nobody has recorded yet, and warns when the issue looks like it contradicts or repeats an earlier decision.
- **In Rovo**, the *Decision Historian* agent answers "what did we decide about X and why?" and "does this ticket go against anything?", always citing decision ids, and a source issue (with a link) only when the decision has one.
- **In MCP clients**, the same four tools are exposed through the Atlassian MCP server (`rovo:mcp`). We tested this with the official MCP Python SDK client (OAuth 2.1 consent, tool list, two tool calls). We did not test Claude, Cursor or a Rovo Studio custom agent.

Category: **Apps for Software Teams**. Bonus categories: **Best app with Atlassian MCP** (`rovo:mcp`) and **Best Agents** (`rovo:agent` + reusable `action` modules).

## What's in the app

| Forge module | What it does |
|---|---|
| `jira:issuePanel` (UI Kit) | Decisions panel on each issue: recorded decisions, unrecorded candidates from comments, conflict warnings, "Record a decision" form with preview |
| `jira:projectPage` (UI Kit) | Searchable ledger for the project, superseded history, sample data button for a fresh install |
| `action` × 4 | `search-decisions`, `get-decision-context`, `check-decision-conflicts`, `record-decision` |
| `rovo:mcp` | Exposes the four actions as MCP tools |
| `rovo:agent` | Decision Historian, uses the same four actions |
| Forge KVS | Stores decisions, drafts and the id counter (`storage:app`) |

Jira data is always read with `asUser()`, so the app never shows someone an issue they couldn't open themselves.

### How a decision is recorded

Writing is two steps on purpose, for people and agents alike:

1. `record-decision` without `confirm` validates the input, checks it against existing decisions, and parks a draft for 30 minutes. Nothing is saved.
2. The user sees the preview (and any overlap). Only a second call with `confirm=true` and the same `draftId`, from the same Atlassian account, saves it.

If a decision replaces an older one (`supersedes: DEC-4`), the old one is marked superseded and drops out of default search, but stays in the history. When a decision is saved from an issue, the app leaves a short comment on that issue pointing to the ledger entry.

### How conflict checking works

No LLM is involved in the check itself. It runs in the Forge function and is deterministic, so the same ticket always gets the same answer:

- TF-IDF similarity between the new work and each active decision finds candidates.
- A finding is marked **contradicts** when the new work takes the opposite stance on the decision's subject ("remove the feature flags" vs "ship behind feature flags", "deploy on Friday evening" vs "freeze deploys on Fridays"), or when it proposes an option the decision already considered and rejected ("move reporting to MongoDB" when MongoDB was a rejected alternative).
- **restates** means the ticket repeats something already decided. **related** is just topical overlap.

Every finding carries the reason, the overlapping terms and the sentences that triggered it. It is a prompt to go and read the decision, not a verdict, and the UI and agent both say so. The Rovo agent does the conversational part: explaining, comparing, and asking for a rationale when a comment doesn't give one.

## Project layout

```
manifest.yml               Forge modules, scopes, runtime
src/actions.js             Rovo action / MCP tool handlers
src/resolvers.js           UI resolver functions
src/service.js             Shared logic used by both
src/jira.js                Jira REST calls (asUser)
src/core/                  Pure logic: text, extraction, similarity, conflicts, ledger
src/storage/kvsStore.js    Forge KVS adapter
src/frontend/              UI Kit issue panel and project page
skills/decision-ledger/    SKILL.md for third-party agents using the MCP tools
test/                      Unit tests (node:test, no Forge needed)
docs/TESTING.md            Install and test steps for judges
docs/DEMO_SCRIPT.md        Captioned demo plan + demo.srt
scripts/deploy.sh          Non-interactive deploy (needs ATLASSIAN_API_TOKEN)
```

## Running it yourself

Requirements: Node.js 22 or 24, Forge CLI (`npm install -g @forge/cli`), an Atlassian account and a site with Jira and Rovo (a Forge demo site works: `forge site provision`).

```bash
npm install
npm test                 # unit tests, no login needed
forge login              # Atlassian email + API token
forge register           # creates the app and fills in app.id in manifest.yml
forge deploy
forge install --demo-site    # or: forge install --site <your-site>.atlassian.net --product jira
```

Then open any Jira issue and look for the **Decisions** panel, or open Rovo chat and pick **Decision Historian**.

## Connect from an MCP client

Verified on 2026-12-12 against a Forge demo site: the official MCP Python SDK client signed in through the OAuth 2.1 consent screen, `tools/list` returned the four tools, `search-decisions` with "database" returned DEC-2, and `check-decision-conflicts` on "Migrate the reporting service to MongoDB" returned `possible_conflict` (contradicts DEC-2). The Rovo agent works through the app's own *Decision Historian*. Using the tools from a Rovo Studio custom agent has not been tested.

1. A site admin turns the tools on: Atlassian Administration → Apps → Sites → *your site* → Connected apps → Decision Ledger → app details → **Enable tools** ("Expose tools to MCP-compatible apps"). It is off by default and set per site. There are no per-tool checkboxes.
2. Add the endpoint to your client as a remote MCP server: `https://mcp.atlassian.com/forge/<appId>` (the UUID part of `app.id` in `manifest.yml`, currently `542e5c77-8370-47bf-b014-6c74907a285c`).
3. Approve the consent screen and pick the site. Tools run as the signed-in user.

`scripts/mcp_smoke.py` and `scripts/mcp_smoke_wait.py` are the test clients used above. See `skills/decision-ledger/SKILL.md` for how an agent should use the tools. The MCP features are Preview in Forge.

## Limits worth knowing

- Extraction only looks at Jira issue descriptions and comments in English. Confluence pages are not read yet.
- Conflict detection is wording-based. It will miss a contradiction phrased with completely different words, and it can flag something that only looks contradictory. That's why each finding shows its evidence.
- `rovo:mcp` and external MCP clients are Preview features in Forge.
- The ledger is per installation (per site). It is sized for hundreds of decisions, not tens of thousands.

## License

MIT
