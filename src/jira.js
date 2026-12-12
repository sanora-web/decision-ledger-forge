// Jira REST calls. Everything runs asUser(), so the app never shows a person an issue they can't open.
import api, { route } from '@forge/api';
import { adfToText } from './core/text.js';

export const jiraClient = {
  async getBaseUrl() {
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
    if (!res.ok) return null;
    const info = await res.json();
    return info.baseUrl || null;
  },

  async getIssue(issueKey) {
    const res = await api
      .asUser()
      .requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,issuelinks,comment,project`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Jira returned ${res.status} for ${issueKey}`);
    return toIssue(await res.json());
  },

  async addComment(issueKey, text) {
    const body = { body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] } };
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return res.ok;
  }
};

export function toIssue(raw) {
  const f = raw.fields || {};
  return {
    key: raw.key,
    summary: f.summary || '',
    status: f.status?.name || '',
    projectKey: f.project?.key || raw.key?.split('-')[0],
    description: adfToText(f.description).trim(),
    links: (f.issuelinks || [])
      .map((l) => ({ type: l.type?.name, issue: l.outwardIssue || l.inwardIssue }))
      .filter((l) => l.issue)
      .map((l) => ({ type: l.type, key: l.issue.key, summary: l.issue.fields?.summary || '' })),
    comments: (f.comment?.comments || []).map((c) => ({
      id: c.id,
      author: c.author?.displayName || 'Unknown',
      created: c.created,
      text: adfToText(c.body).trim()
    }))
  };
}
