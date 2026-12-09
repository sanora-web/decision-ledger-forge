export const DECISIONS = [
  { id: 'DEC-1', summary: 'Ship new customer-facing features behind feature flags', rationale: 'Lets us turn things off without a hotfix release', alternatives: ['Long-lived release branches'], status: 'active', issueKey: 'SCRUM-3', projectKey: 'SCRUM' },
  { id: 'DEC-2', summary: 'Keep Postgres as the database for the reporting service', rationale: 'The team knows it and the data fits in one node for the next year', alternatives: ['MongoDB', 'DynamoDB'], status: 'active', issueKey: 'SCRUM-5', projectKey: 'SCRUM' },
  { id: 'DEC-3', summary: 'Freeze production deploys on Fridays after 2pm', rationale: 'Weekend incidents had nobody on call to fix them', alternatives: [], status: 'active', issueKey: 'OPS-2', projectKey: 'OPS' },
  { id: 'DEC-4', summary: 'Use REST for the mobile API', rationale: 'Simpler caching', alternatives: ['GraphQL'], status: 'superseded', supersededBy: 'DEC-5', issueKey: 'MOB-1', projectKey: 'MOB' }
];
