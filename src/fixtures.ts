export interface Fixture {
  id: string;
  match: { promptIncludes?: string[]; model?: string; path?: string; method?: string };
  response: { status?: number; headers?: Record<string, string>; body: unknown };
}

export interface FixtureFile {
  version: 1;
  fixtures: Fixture[];
}

export interface StubRequest {
  prompt: string;
  model?: string;
  path: string;
  method: string;
}

export function parseFixtures(raw: string): FixtureFile {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('fixtures file is not valid JSON');
  }
  if (!isRecord(value)) throw new Error('fixtures file must be an object');
  if (value.version !== 1) throw new Error('fixtures version must be 1');
  if (!Array.isArray(value.fixtures) || value.fixtures.length === 0) throw new Error('fixtures must be a non-empty array');
  const ids = new Set<string>();
  const fixtures = value.fixtures.map((item, index) => normalizeFixture(item, index, ids));
  return { version: 1, fixtures };
}

function normalizeFixture(value: unknown, index: number, ids: Set<string>): Fixture {
  if (!isRecord(value) || typeof value.id !== 'string' || value.id.length === 0) throw new Error(`fixture ${index} needs an id`);
  if (ids.has(value.id)) throw new Error(`duplicate fixture id: ${value.id}`);
  ids.add(value.id);
  if (!isRecord(value.match)) throw new Error(`fixture ${value.id} needs a match object`);
  if (!isRecord(value.response) || !('body' in value.response)) throw new Error(`fixture ${value.id} needs response.body`);
  const status = value.response.status === undefined ? 200 : value.response.status;
  if (typeof status !== 'number' || status < 100 || status > 599) throw new Error(`fixture ${value.id} has an invalid status`);
  return {
    id: value.id,
    match: {
      promptIncludes: optionalStringArray(value.match.promptIncludes, `fixture ${value.id} promptIncludes`),
      model: optionalString(value.match.model, `fixture ${value.id} model`),
      path: optionalString(value.match.path, `fixture ${value.id} path`),
      method: optionalString(value.match.method, `fixture ${value.id} method`),
    },
    response: {
      status,
      headers: optionalHeaders(value.response.headers, `fixture ${value.id} headers`),
      body: value.response.body,
    },
  };
}

function optionalString(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${label} must be a non-empty string`);
  return value;
}

function optionalStringArray(value: unknown, label: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.length === 0)) throw new Error(`${label} must be an array of non-empty strings`);
  return value;
}

function optionalHeaders(value: unknown, label: string): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error(`${label} must be an object`);
  const headers: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== 'string') throw new Error(`${label} values must be strings`);
    headers[key] = item;
  }
  return headers;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function selectFixture(file: FixtureFile, request: StubRequest): Fixture | undefined {
  const prompt = request.prompt.toLowerCase();
  let best: Fixture | undefined;
  let bestScore = -1;
  for (const fixture of file.fixtures) {
    const score = scoreFixture(fixture, request, prompt);
    if (score > bestScore) { best = fixture; bestScore = score; }
  }
  return best;
}

function scoreFixture(fixture: Fixture, request: StubRequest, prompt: string): number {
  let score = 0;
  if (fixture.match.method && fixture.match.method.toUpperCase() !== request.method.toUpperCase()) return -1;
  if (fixture.match.method) score += 1;
  if (fixture.match.path && fixture.match.path !== request.path) return -1;
  if (fixture.match.path) score += 2;
  if (fixture.match.model && fixture.match.model !== request.model) return -1;
  if (fixture.match.model) score += 3;
  for (const term of fixture.match.promptIncludes ?? []) {
    if (!prompt.includes(term.toLowerCase())) return -1;
    score += 10 + term.length;
  }
  return score;
}
