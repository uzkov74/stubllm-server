# stubllm-server

Local HTTP stub for prompt tests against canned LLM responses. It keeps webhook payload fixtures deterministic so tests do not call a real model.

## Why this exists
Prompt tests get noisy when the model, network, or latency changes. This server returns fixture-backed responses from a JSON file and never uses a clock or random id.

## Behavior
- POST /v1/chat/completions accepts OpenAI-style messages.
- POST /v1/responses accepts a plain `input` string.
- GET /health reports the loaded fixture count.
- Fixtures match by model, path, method, and prompt substrings.
- The longest matching prompt substring wins.
- Unknown prompts return a 404 JSON error instead of a fabricated response.
- Response ids are hashes of the fixture id and prompt, so repeated calls are stable.
- CORS headers are not set; run tests on localhost.

## Usage
```sh
node --experimental-strip-types src/cli.ts --port 8787 --fixtures fixtures.json
curl -s localhost:8787/health
curl -s localhost:8787/v1/chat/completions -H 'content-type: application/json' -d '{"model":"stub-llm","messages":[{"role":"user","content":"summarize this webhook payload"}]}'
```

Fixture shape:
```json
{
  "version": 1,
  "fixtures": [
    {
      "id": "webhook-summary",
      "match": { "promptIncludes": ["webhook payload"] },
      "response": { "body": "The event is a payment.succeeded webhook." }
    }
  ]
}
```

## Caveats
- This is a test double, not a model. It only echoes configured bodies.
- Streaming responses are not implemented.
- Fixture order matters only when match scores tie.

## Tests
```sh
npm test
```
