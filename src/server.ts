import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { selectFixture } from './fixtures.ts';
import type { FixtureFile, StubRequest } from './fixtures.ts';

export interface StubServerOptions {
  fixtures: FixtureFile;
  host?: string;
  port?: number;
}

export interface RunningStub {
  server: Server;
  url: string;
  close: () => Promise<void>;
}

export function startStubServer(options: StubServerOptions): Promise<RunningStub> {
  const server = createServer((request, response) => { void handle(options.fixtures, request, response); });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') { reject(new Error('server did not bind to a TCP port')); return; }
      const host = options.host ?? '127.0.0.1';
      resolve({ server, url: `http://${host}:${address.port}`, close: () => new Promise((done, fail) => server.close((error) => error ? fail(error) : done())) });
    });
  });
}

async function handle(fixtures: FixtureFile, request: IncomingMessage, response: ServerResponse): Promise<void> {
  try {
    const url = new URL(request.url ?? '/', 'http://stub.local');
    if (request.method === 'GET' && url.pathname === '/health') {
      return send(response, 200, { status: 'ok', fixtures: fixtures.fixtures.length });
    }
    if (request.method === 'POST' && url.pathname === '/v1/chat/completions') {
      const body = await readJson(request);
      return respond(fixtures, request, response, url.pathname, extractChatPrompt(body), stringField(body, 'model'));
    }
    if (request.method === 'POST' && url.pathname === '/v1/responses') {
      const body = await readJson(request);
      return respond(fixtures, request, response, url.pathname, extractInput(body), stringField(body, 'model'));
    }
    send(response, 404, { error: { type: 'not_found', message: 'route not found' } });
  } catch (error) {
    send(response, 400, { error: { type: 'bad_request', message: error instanceof Error ? error.message : 'bad request' } });
  }
}

function respond(fixtures: FixtureFile, request: IncomingMessage, response: ServerResponse, path: string, prompt: string, model?: string): void {
  const stubRequest: StubRequest = { prompt, model, path, method: request.method ?? 'POST' };
  const fixture = selectFixture(fixtures, stubRequest);
  if (!fixture) { send(response, 404, { error: { type: 'fixture_not_found', message: 'no fixture matched the request' } }); return; }
  const id = createHash('sha256').update(`${fixture.id}\n${prompt}`).digest('hex').slice(0, 24);
  const text = typeof fixture.response.body === 'string' ? fixture.response.body : JSON.stringify(fixture.response.body) ?? '';
  const payload = path === '/v1/responses'
    ? { id: `resp_${id}`, object: 'response', created: 0, model: model ?? 'stub-llm', output_text: text, output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }], fixture_id: fixture.id }
    : { id: `chatcmpl-${id}`, object: 'chat.completion', created: 0, model: model ?? 'stub-llm', choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }], fixture_id: fixture.id };
  send(response, fixture.response.status ?? 200, payload, fixture.response.headers);
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error('request body is too large');
  }
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('request body is not valid JSON'); }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('request body must be a JSON object');
  return value as Record<string, unknown>;
}

function extractChatPrompt(body: Record<string, unknown>): string {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (typeof message !== 'object' || message === null) continue;
    const content = (message as Record<string, unknown>).content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      for (const part of content) {
        if (typeof part === 'object' && part !== null && typeof (part as Record<string, unknown>).text === 'string') return (part as Record<string, unknown>).text as string;
      }
    }
  }
  return '';
}

function extractInput(body: Record<string, unknown>): string {
  if (typeof body.input === 'string') return body.input;
  if (typeof body.prompt === 'string') return body.prompt;
  return '';
}

function stringField(body: Record<string, unknown>, key: string): string | undefined {
  return typeof body[key] === 'string' ? body[key] as string : undefined;
}

function send(response: ServerResponse, status: number, payload: unknown, headers?: Record<string, string>): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  response.end(JSON.stringify(payload));
}
