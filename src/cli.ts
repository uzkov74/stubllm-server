#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseFixtures } from './fixtures.ts';
import { startStubServer } from './server.ts';

interface Options {
  port: number;
  host: string;
  fixtures: string;
  help: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { port: 8787, host: '127.0.0.1', fixtures: '', help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--port') options.port = readPort(argv[++index]);
    else if (arg === '--host') options.host = readValue(argv[++index], '--host');
    else if (arg === '--fixtures') options.fixtures = readValue(argv[++index], '--fixtures');
    else throw new Error(`unknown argument: ${arg}`);
  }
  if (!options.help && !options.fixtures) throw new Error('--fixtures is required');
  return options;
}

function readValue(value: string | undefined, flag: string): string {
  if (!value || value.startsWith('--')) throw new Error(`${flag} needs a value`);
  return value;
}

function readPort(value: string | undefined): number {
  const port = Number(readValue(value, '--port'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be between 1 and 65535');
  return port;
}

function usage(): string {
  return 'Usage: stubllm --fixtures fixtures.json [--port 8787] [--host 127.0.0.1]';
}

async function main(argv: string[]): Promise<number> {
  try {
    const options = parseArgs(argv);
    if (options.help) { console.log(usage()); return 0; }
    const fixtures = parseFixtures(await readFile(resolve(options.fixtures), 'utf8'));
    const running = await startStubServer({ fixtures, port: options.port, host: options.host });
    console.log(`stub server listening on ${running.url} with ${fixtures.fixtures.length} fixtures`);
    const stop = () => { void running.close().then(() => process.exit(0)); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

const code = await main(process.argv.slice(2));
if (code !== 0) process.exit(code);
