// Resolver for the UI Kit surfaces (issue panel + project page).
import Resolver from '@forge/resolver';
import { createLedger } from './core/ledger.js';
import { kvsStore } from './storage/kvsStore.js';
import { jiraClient } from './jira.js';
import { createService, safely, seedSamples } from './service.js';

const service = () => createService({ ledger: createLedger(kvsStore), jira: jiraClient });
const resolver = new Resolver();

const issueKeyOf = (context) => context?.extension?.issue?.key;
const projectKeyOf = (context) => context?.extension?.project?.key;

resolver.define('getPanelData', ({ context }) =>
  safely(async () => {
    const s = service();
    const key = issueKeyOf(context);
    const [ctx, conflicts] = await Promise.all([s.context({ issueKey: key }), s.conflicts({ issueKey: key })]);
    return { ...ctx, conflicts };
  })
);

resolver.define('searchDecisions', ({ payload, context }) =>
  safely(() =>
    service().search({
      query: payload?.query,
      projectKey: payload?.allProjects ? undefined : projectKeyOf(context),
      includeSuperseded: payload?.includeSuperseded
    })
  )
);

resolver.define('prepareDecision', ({ payload, context }) =>
  safely(() =>
    service().record(
      {
        summary: payload?.summary,
        rationale: payload?.rationale,
        alternatives: payload?.alternatives,
        supersedes: payload?.supersedes || undefined,
        issueKey: issueKeyOf(context),
        projectKey: projectKeyOf(context),
        sourceType: payload?.sourceType || 'manual',
        confirm: false
      },
      context?.accountId
    )
  )
);

resolver.define('confirmDecision', ({ payload, context }) =>
  safely(() => service().record({ confirm: true, draftId: payload?.draftId }, context?.accountId))
);

resolver.define('seedSamples', ({ context }) =>
  safely(() => seedSamples(createLedger(kvsStore), projectKeyOf(context), context?.accountId))
);

export const handler = resolver.getDefinitions();
