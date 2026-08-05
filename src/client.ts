export interface StubCompletion {
  fixtureId: string;
  content: string;
  raw: unknown;
}

export class StubClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(baseUrl: string, fetchImpl: typeof fetch = fetch) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetchImpl = fetchImpl;
  }

  async complete(prompt: string, model = 'stub-llm'): Promise<StubCompletion> {
    const response = await this.fetchImpl(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] }),
    });
    const raw: unknown = await response.json();
    if (!response.ok) throw new Error(`stub server returned ${response.status}`);
    const record = raw as Record<string, unknown>;
    const choices = Array.isArray(record.choices) ? record.choices : [];
    const first = choices[0] as Record<string, unknown> | undefined;
    const message = first && typeof first.message === 'object' && first.message !== null ? first.message as Record<string, unknown> : {};
    return { fixtureId: typeof record.fixture_id === 'string' ? record.fixture_id : '', content: typeof message.content === 'string' ? message.content : '', raw };
  }

  async health(): Promise<{ status: string; fixtures: number }> {
    const response = await this.fetchImpl(`${this.baseUrl}/health`);
    if (!response.ok) throw new Error(`health check returned ${response.status}`);
    return await response.json() as { status: string; fixtures: number };
  }
}
