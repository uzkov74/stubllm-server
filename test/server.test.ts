import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFixtures, selectFixture } from '../src/fixtures.ts';
import { startStubServer } from '../src/server.ts';
import { StubClient } from '../src/client.ts';

const fixtureJson = JSON.stringify({
  version: 1,
  fixtures: [
    { id: 'short', match: { promptIncludes: ['webhook'] }, response: { body: 'short match' } },
    { id: 'webhook-summary', match: { promptIncludes: ['webhook', 'payment.succeeded'] }, response: { body: 'The event is a payment.succeeded webhook.' } },
  ],
});

test('longest prompt match wins', () => {
  const file = parseFixtures(fixtureJson);
  const match = selectFixture(file, { prompt: 'summarize this webhook payment.succeeded event', path: '/v1/chat/completions', method: 'POST' });
  assert.equal(match?.id, 'webhook-summary');
});

test('chat completions are deterministic', async () => {
  const running = await startStubServer({ fixtures: parseFixtures(fixtureJson), port: 0 });
  try {
    const client = new StubClient(running.url);
    const first = await client.complete('summarize this webhook payment.succeeded event');
    const second = await client.complete('summarize this webhook payment.succeeded event');
    assert.equal(first.content, 'The event is a payment.succeeded webhook.');
    assert.equal(first.fixtureId, 'webhook-summary');
    assert.deepEqual(second.raw, first.raw);
  } finally {
    await running.close();
  }
});

test('unknown prompts return a fixture error', async () => {
  const running = await startStubServer({ fixtures: parseFixtures(fixtureJson), port: 0 });
  try {
    const response = await fetch(`${running.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'unmatched' }] }),
    });
    assert.equal(response.status, 404);
    const body = await response.json() as { error: { type: string } };
    assert.equal(body.error.type, 'fixture_not_found');
  } finally {
    await running.close();
  }
});
