// Business logic shared by the Rovo actions (MCP tools + agent) and the UI resolvers.
// Dependencies are injected so tests can run without Forge.
import { extractDecisionCandidates } from './core/extract.js';
import { ISSUE_KEY, LedgerError } from './core/ledger.js';

export function createService({ ledger, jira }) {
  // The site base URL comes from the Jira API (never guessed). If it can't be read, links are left out.
  let baseUrlPromise;
  async function briefer() {
    baseUrlPromise ||= Promise.resolve(jira.getBaseUrl ? jira.getBaseUrl() : null).catch(() => null);
    const baseUrl = await baseUrlPromise;
    return (d) => brief(d, baseUrl);
  }

  async function loadIssue(issueKey) {
    if (!ISSUE_KEY.test(String(issueKey || ''))) throw new LedgerError('bad_issue', `"${issueKey}" is not a Jira issue key like PROJ-123.`);
    const issue = await jira.getIssue(issueKey);
    if (!issue) throw new LedgerError('not_found', `Issue ${issueKey} was not found, or you don't have permission to see it.`);
    return issue;
  }

  function issueText(issue) {
    return `${issue.summary}. ${issue.description}`;
  }

  return {
    async search({ query, projectKey, includeSuperseded }) {
      const results = await ledger.search(query, { projectKey, includeSuperseded: toBool(includeSuperseded) });
      const brief = await briefer();
      return {
        query: query || '',
        count: results.length,
        decisions: results.map((r) => ({ ...brief(r.decision), matchScore: r.score, matchedTerms: r.terms }))
      };
    },

    async context({ issueKey }) {
      const brief = await briefer();
      const issue = await loadIssue(issueKey);
      const linkedKeys = issue.links.map((l) => l.key);
      const recorded = await ledger.forIssues([issue.key]);
      const onLinked = await ledger.forIssues(linkedKeys);
      const recordedSummaries = new Set(recorded.map((d) => d.summary.toLowerCase()));
      const candidates = [];
      for (const c of issue.comments) {
        for (const cand of extractDecisionCandidates(c.text, { issueKey: issue.key, commentId: c.id, author: c.author, created: c.created })) {
          if (!recordedSummaries.has(cand.summary.toLowerCase())) candidates.push(cand);
        }
      }
      for (const cand of extractDecisionCandidates(issue.description, { issueKey: issue.key, author: 'issue description' })) {
        if (!recordedSummaries.has(cand.summary.toLowerCase())) candidates.push(cand);
      }
      const shown = new Set([...recorded, ...onLinked].map((d) => d.id));
      const related = (await ledger.search(issueText(issue), { limit: 5 }))
        .filter((r) => !shown.has(r.decision.id) && r.score >= 0.1)
        .map((r) => ({ ...brief(r.decision), matchScore: r.score, matchedTerms: r.terms }));
      return {
        issue: { key: issue.key, summary: issue.summary, status: issue.status, linkedIssues: issue.links },
        recordedOnThisIssue: recorded.map(brief),
        recordedOnLinkedIssues: onLinked.map(brief),
        relatedDecisions: related,
        unrecordedCandidates: candidates.slice(0, 10)
      };
    },

    async conflicts({ issueKey, text }) {
      const brief = await briefer();
      let subject;
      let body;
      if (text && String(text).trim()) {
        subject = 'the provided text';
        body = String(text);
      } else {
        const issue = await loadIssue(issueKey);
        subject = issue.key;
        body = issueText(issue);
      }
      const hits = await ledger.checkConflicts(body);
      return {
        checked: subject,
        verdict: hits.some((h) => h.kind === 'contradicts') ? 'possible_conflict' : hits.length ? 'related_decisions_found' : 'no_known_conflicts',
        findings: hits.map((h) => ({
          kind: h.kind,
          reason: h.reason,
          score: h.score,
          decision: brief(h.decision),
          sharedTerms: h.terms,
          evidenceFromNewWork: h.evidence
        })),
        note: 'Findings are based on wording overlap and negation cues. Read the decision before treating it as a real conflict.'
      };
    },

    async record(input, accountId) {
      const brief = await briefer();
      if (toBool(input.confirm)) {
        if (!input.draftId) throw new LedgerError('no_draft', 'Call record-decision without confirm first, show the preview to the user, then confirm with the draftId you got back.');
        const decision = await ledger.commit(String(input.draftId), accountId);
        let commentPosted = false;
        if (decision.issueKey && jira.addComment) {
          commentPosted = await jira
            .addComment(decision.issueKey, `Recorded in Decision Ledger as ${decision.id}: ${decision.summary}`)
            .catch(() => false);
        }
        return { status: 'recorded', decision: brief(decision), commentPosted };
      }
      if (input.issueKey) {
        // The agent fills inputs from chat, so a made-up key must not end up on a decision.
        const issue = await jira.getIssue(input.issueKey);
        if (!issue) throw new LedgerError('not_found', `Issue ${input.issueKey} was not found, or you don't have permission to see it. Record the decision without an issue key, or use a key the user gave you.`);
      }
      const prepared = await ledger.prepare(input, accountId);
      return {
        status: 'needs_confirmation',
        draftId: prepared.draftId,
        expiresAt: prepared.expiresAt,
        preview: prepared.preview,
        conflicts: prepared.conflicts.map((c) => ({ kind: c.kind, reason: c.reason, score: c.score, decision: brief(c.decision) })),
        instructions: 'Nothing has been saved yet. Show this preview (and any conflicts) to the user. Only if they say yes, call record-decision again with confirm=true and this draftId.'
      };
    }
  };
}

// Example decisions so a fresh install has something to look at. Only runs on an empty ledger.
export const SAMPLE_DECISIONS = [
  { summary: 'Ship new customer-facing features behind feature flags', rationale: 'We can switch a feature off without a hotfix release, and support can enable it per customer', alternatives: 'Long-lived release branches; Canary deploys only' },
  { summary: 'Keep Postgres as the database for the reporting service', rationale: 'Everyone on the team knows it, and the reporting data fits on one node for at least the next year', alternatives: 'MongoDB; DynamoDB' },
  { summary: 'Freeze production deploys on Fridays after 2pm', rationale: 'Two weekend incidents in a row had nobody on call who knew the change', alternatives: 'Deploy any time with mandatory on-call' },
  { summary: 'Use REST for the public mobile API', rationale: 'HTTP caching through the CDN matters more than flexible queries for our app', alternatives: 'GraphQL' }
];

export async function seedSamples(ledger, projectKey, accountId) {
  if ((await ledger.all()).length) return { seeded: 0, message: 'The ledger already has decisions, so no samples were added.' };
  const out = [];
  for (const s of SAMPLE_DECISIONS) {
    const p = await ledger.prepare({ ...s, projectKey, tags: 'sample', sourceType: 'sample' }, accountId);
    out.push(await ledger.commit(p.draftId, accountId));
  }
  return { seeded: out.length, ids: out.map((d) => d.id) };
}

// `source` is only filled in from stored data. A link exists only when the decision has a real issue key
// and the site base URL is known. Samples and manual entries have no source issue and no link.
export function brief(d, baseUrl) {
  const source = d.issueKey
    ? { type: d.sourceType || 'issue', issueKey: d.issueKey, ...(baseUrl ? { url: `${String(baseUrl).replace(/\/$/, '')}/browse/${d.issueKey}` } : {}) }
    : { type: d.sourceType || 'manual', issueKey: null, note: d.sourceType === 'sample' ? 'Added as a sample decision; there is no source issue.' : 'Added by hand; there is no source issue.' };
  return {
    id: d.id,
    summary: d.summary,
    rationale: d.rationale,
    alternatives: d.alternatives,
    status: d.status,
    supersedes: d.supersedes,
    supersededBy: d.supersededBy,
    issueKey: d.issueKey,
    source,
    recordedAt: d.recordedAt
  };
}

export function toBool(v) {
  return v === true || v === 'true' || v === 1 || v === '1' || v === 'yes';
}

// Turns thrown errors into something an agent can read and act on, instead of a stack trace.
export async function safely(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof LedgerError) return { error: e.code, message: e.message };
    console.error(e);
    return { error: 'internal', message: 'Something went wrong on our side. Try again; if it keeps failing, check the app logs.' };
  }
}
