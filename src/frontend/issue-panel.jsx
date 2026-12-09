import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionCard, KindLozenge, RecordForm } from './common';

function Panel() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = () => invoke('getPanelData').then(setData);
  useEffect(() => {
    load();
  }, []);

  if (!data) return <Spinner label="Loading decisions" />;
  if (data.error) return <SectionMessage appearance="error"><Text>{data.message}</Text></SectionMessage>;

  if (form) {
    return (
      <RecordForm
        initial={form}
        onCancel={() => setForm(null)}
        onDone={(d) => {
          setForm(null);
          setNotice(`Saved as ${d.id}.`);
          load();
        }}
      />
    );
  }

  const { conflicts } = data;
  const flagged = (conflicts?.findings || []).filter((f) => f.kind !== 'related');
  const own = data.recordedOnThisIssue;

  return (
    <Stack space="space.200">
      {notice ? <SectionMessage appearance="success"><Text>{notice}</Text></SectionMessage> : null}

      {flagged.length ? (
        <Stack space="space.100">
          <SectionMessage appearance="warning" title="This issue touches decisions the team already made">
            <Text>Worth a look before work starts. Matching is based on wording, so read the decision itself.</Text>
          </SectionMessage>
          {flagged.map((f) => (
            <Stack key={f.decision.id} space="space.050">
              <DecisionCard d={f.decision} extra={<KindLozenge kind={f.kind} />} onSupersede={(d) => setForm({ supersedes: d.id })} />
              <Text size="small">{f.reason}</Text>
              {f.evidenceFromNewWork?.length ? <Text size="small">In this issue: “{f.evidenceFromNewWork[0]}”</Text> : null}
            </Stack>
          ))}
        </Stack>
      ) : null}

      <Stack space="space.100">
        <Heading as="h4">Decided here</Heading>
        {own.length ? own.map((d) => <DecisionCard key={d.id} d={d} onSupersede={(x) => setForm({ supersedes: x.id })} />) : <Text>Nothing recorded on this issue yet.</Text>}
      </Stack>

      {data.unrecordedCandidates.length ? (
        <Stack space="space.100">
          <Heading as="h4">Found in comments, not in the ledger yet</Heading>
          {data.unrecordedCandidates.map((c, i) => (
            <Stack key={i} space="space.050">
              <Text>“{c.quote}”</Text>
              <Text size="small">{c.source.author}{c.source.created ? ` · ${c.source.created.slice(0, 10)}` : ''}</Text>
              <Inline>
                <Button onClick={() => setForm({ summary: c.summary, rationale: c.rationale, sourceType: 'comment' })}>Add to ledger</Button>
              </Inline>
            </Stack>
          ))}
        </Stack>
      ) : null}

      {data.recordedOnLinkedIssues.length || data.relatedDecisions.length ? (
        <Stack space="space.100">
          <Heading as="h4">Related decisions</Heading>
          {[...data.recordedOnLinkedIssues, ...data.relatedDecisions].map((d) => (
            <DecisionCard key={d.id} d={d} />
          ))}
        </Stack>
      ) : null}

      <Inline space="space.100">
        <Button appearance="primary" onClick={() => setForm({})}>Record a decision</Button>
        <Button appearance="subtle" onClick={load}>Refresh</Button>
      </Inline>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>
);
