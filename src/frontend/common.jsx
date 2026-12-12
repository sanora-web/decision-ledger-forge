import React, { useState } from 'react';
import { Box, Button, Inline, Lozenge, SectionMessage, Stack, Strong, Text, TextArea, Textfield, Label } from '@forge/react';
import { invoke } from '@forge/bridge';

export function StatusLozenge({ status }) {
  return status === 'superseded' ? <Lozenge appearance="removed">Superseded</Lozenge> : <Lozenge appearance="success">Active</Lozenge>;
}

const KIND = {
  contradicts: { label: 'May contradict', appearance: 'removed' },
  restates: { label: 'Already decided', appearance: 'moved' },
  related: { label: 'Related', appearance: 'default' }
};

export function KindLozenge({ kind }) {
  const k = KIND[kind] || KIND.related;
  return <Lozenge appearance={k.appearance}>{k.label}</Lozenge>;
}

export function DecisionCard({ d, extra, onSupersede }) {
  return (
    <Box padding="space.100" backgroundColor="color.background.neutral.subtle">
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Strong>{d.id}</Strong>
          <StatusLozenge status={d.status} />
          {extra}
        </Inline>
        <Text>{d.summary}</Text>
        {d.rationale ? <Text size="small">Why: {d.rationale}</Text> : null}
        {d.alternatives?.length ? <Text size="small">Considered: {d.alternatives.join('; ')}</Text> : null}
        <Text size="small">
          {d.issueKey ? `From ${d.issueKey}` : d.source?.type === 'sample' ? 'Sample decision' : 'Added manually'}
          {d.recordedAt ? ` · ${d.recordedAt.slice(0, 10)}` : ''}
          {d.supersedes ? ` · replaces ${d.supersedes}` : ''}
          {d.supersededBy ? ` · replaced by ${d.supersededBy}` : ''}
        </Text>
        {onSupersede && d.status !== 'superseded' ? (
          <Inline>
            <Button appearance="subtle" onClick={() => onSupersede(d)}>Replace with a new decision</Button>
          </Inline>
        ) : null}
      </Stack>
    </Box>
  );
}

// Two-step form: Preview (server validates + checks conflicts, saves nothing) -> Confirm (writes).
export function RecordForm({ initial = {}, onDone, onCancel }) {
  const [summary, setSummary] = useState(initial.summary || '');
  const [rationale, setRationale] = useState(initial.rationale || '');
  const [alternatives, setAlternatives] = useState(initial.alternatives || '');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const supersedes = initial.supersedes;

  async function doPreview() {
    setBusy(true);
    setError(null);
    const res = await invoke('prepareDecision', { summary, rationale, alternatives, supersedes, sourceType: initial.sourceType });
    setBusy(false);
    if (res.error) setError(res.message);
    else setPreview(res);
  }

  async function doConfirm() {
    setBusy(true);
    const res = await invoke('confirmDecision', { draftId: preview.draftId });
    setBusy(false);
    if (res.error) setError(res.message);
    else onDone(res.decision);
  }

  if (preview) {
    return (
      <Stack space="space.100">
        <SectionMessage appearance={preview.conflicts.length ? 'warning' : 'information'} title="Check before saving">
          <Text>{preview.preview.summary}</Text>
          <Text size="small">Why: {preview.preview.rationale}</Text>
          {supersedes ? <Text size="small">This will mark {supersedes} as superseded.</Text> : null}
          {preview.conflicts.length ? <Text>Possible overlap with existing decisions:</Text> : <Text>No overlapping decisions found.</Text>}
        </SectionMessage>
        {preview.conflicts.map((c) => (
          <Stack key={c.decision.id} space="space.050">
            <DecisionCard d={c.decision} extra={<KindLozenge kind={c.kind} />} />
            <Text size="small">{c.reason}</Text>
          </Stack>
        ))}
        {error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : null}
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={busy} onClick={doConfirm}>Save to ledger</Button>
          <Button appearance="subtle" onClick={() => setPreview(null)}>Edit</Button>
          <Button appearance="subtle" onClick={onCancel}>Cancel</Button>
        </Inline>
      </Stack>
    );
  }

  return (
    <Stack space="space.100">
      {supersedes ? <Text>Replacing {supersedes}</Text> : null}
      <Label labelFor="dl-summary">Decision (one sentence)</Label>
      <Textfield id="dl-summary" name="summary" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Keep Postgres for the reporting service" />
      <Label labelFor="dl-why">Why</Label>
      <TextArea id="dl-why" name="rationale" value={rationale} onChange={(e) => setRationale(e.target.value)} placeholder="What made this the right call?" />
      <Label labelFor="dl-alt">Options we didn't pick (optional, separate with ;)</Label>
      <Textfield id="dl-alt" name="alternatives" value={alternatives} onChange={(e) => setAlternatives(e.target.value)} />
      {error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : null}
      <Inline space="space.100">
        <Button appearance="primary" isDisabled={busy} onClick={doPreview}>Preview</Button>
        <Button appearance="subtle" onClick={onCancel}>Cancel</Button>
      </Inline>
    </Stack>
  );
}
