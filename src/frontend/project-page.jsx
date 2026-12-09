import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, SectionMessage, Spinner, Stack, Text, Textfield, Toggle, Label } from '@forge/react';
import { invoke } from '@forge/bridge';
import { DecisionCard, RecordForm } from './common';

function Ledger() {
  const [query, setQuery] = useState('');
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const [allProjects, setAllProjects] = useState(false);
  const [result, setResult] = useState(null);
  const [form, setForm] = useState(null);

  const search = (q = query) => {
    setResult(null);
    invoke('searchDecisions', { query: q, includeSuperseded, allProjects }).then(setResult);
  };
  useEffect(() => {
    search('');
  }, [includeSuperseded, allProjects]);

  if (form) {
    return <RecordForm initial={form} onCancel={() => setForm(null)} onDone={() => { setForm(null); search(); }} />;
  }

  return (
    <Stack space="space.200">
      <Heading as="h2">Decision Ledger</Heading>
      <Text>Every decision this project has written down, with the reason and what it replaced.</Text>
      <Inline space="space.100" alignBlock="end">
        <Textfield name="q" placeholder="Search, e.g. feature flags, postgres, release freeze" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Button appearance="primary" onClick={() => search()}>Search</Button>
      </Inline>
      <Inline space="space.200">
        <Inline alignBlock="center"><Toggle id="sup" isChecked={includeSuperseded} onChange={() => setIncludeSuperseded(!includeSuperseded)} /><Label labelFor="sup">Show superseded</Label></Inline>
        <Inline alignBlock="center"><Toggle id="all" isChecked={allProjects} onChange={() => setAllProjects(!allProjects)} /><Label labelFor="all">All projects</Label></Inline>
      </Inline>
      {!result ? <Spinner label="Searching" /> : result.error ? (
        <SectionMessage appearance="error"><Text>{result.message}</Text></SectionMessage>
      ) : result.decisions.length ? (
        <Stack space="space.100">
          {result.decisions.map((d) => <DecisionCard key={d.id} d={d} onSupersede={(x) => setForm({ supersedes: x.id })} />)}
        </Stack>
      ) : (
        <Stack space="space.100">
          <Text>No decisions match. Record one from an issue, or ask the Decision Historian agent in Rovo.</Text>
          {!query && !includeSuperseded ? (
            <Inline>
              <Button onClick={() => invoke('seedSamples').then(() => search(''))}>Add four example decisions</Button>
            </Inline>
          ) : null}
        </Stack>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <Ledger />
  </React.StrictMode>
);
