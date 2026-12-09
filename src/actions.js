// Rovo action handlers. Each one is exposed both to the Decision Historian agent and,
// through the rovo:mcp module, to Rovo Studio agents and external MCP clients.
import { createLedger, ISSUE_KEY } from './core/ledger.js';
import { kvsStore } from './storage/kvsStore.js';
import { jiraClient } from './jira.js';
import { createService, safely } from './service.js';

const service = () => createService({ ledger: createLedger(kvsStore), jira: jiraClient });

// The agent extracts inputs from chat, so they can be wrong. Prefer a valid explicit key,
// fall back to the issue the user is looking at (passed deterministically in payload.context).
export function resolveIssueKey(payload) {
  const explicit = String(payload?.issueKey || '').trim().toUpperCase();
  if (ISSUE_KEY.test(explicit)) return explicit;
  const fromContext = payload?.context?.jira?.issueKey;
  if (typeof fromContext === 'string' && ISSUE_KEY.test(fromContext)) return fromContext;
  return explicit || undefined;
}

// Never trust an accountId passed as an input; read it from the invocation context.
export function accountIdOf(context) {
  return context?.principal?.accountId || context?.accountId || null;
}

export const searchDecisions = (payload) =>
  safely(() => service().search({ query: payload.query, projectKey: payload.projectKey, includeSuperseded: payload.includeSuperseded }));

export const getDecisionContext = (payload) => safely(() => service().context({ issueKey: resolveIssueKey(payload) }));

export const checkDecisionConflicts = (payload) =>
  safely(() => service().conflicts({ issueKey: resolveIssueKey(payload), text: payload.text }));

export const recordDecision = (payload, context) =>
  safely(() =>
    service().record(
      {
        summary: payload.summary,
        rationale: payload.rationale,
        alternatives: payload.alternatives,
        tags: payload.tags,
        supersedes: payload.supersedes ? String(payload.supersedes).toUpperCase() : undefined,
        issueKey: resolveIssueKey(payload),
        sourceType: 'agent',
        confirm: payload.confirm,
        draftId: payload.draftId
      },
      accountIdOf(context)
    )
  );
