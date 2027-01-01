import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { send } from './http.ts';
import type { ServerId, ServerSpec } from './servers.ts';
import { specOf } from './servers.ts';

const ROOT = join(import.meta.dirname, '..');
const SCHEMA = join(ROOT, 'servers/schema.graphql');
const DOTNET = process.env.DOTNET ?? 'dotnet';
const MVN = process.env.MVN ?? 'mvn';
const START_TIMEOUT_MS = 40_000;

// Without a listener a signal ends the process at once and leaves the server running.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => process.exit(1));

export interface Target {
  version?: string;
  dependencies?: Record<string, string>;
}
interface Running {
  url: string;
  version: string;
  /** The installed versions of the direct dependencies, for Node.js servers. */
  packages?: Record<string, string>;
}
interface Command {
  file: string;
  args: string[];
  cwd: string;
  version: string;
  packages?: Record<string, string>;
}

const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });

/** Two runs in one folder overwrite each other's files, and then a server fails to start without saying why. */
export function lock(dir: string): () => void {
  const file = join(dir, '.lock');
  const owner = existsSync(file) ? Number(readFileSync(file, 'utf8')) : undefined;
  if (owner !== undefined && isAlive(owner))
    throw new Error(`${dir} is in use by process ${owner}. Run one at a time, or use another copy of this folder.`);
  writeFileSync(file, String(process.pid));
  const unlock = (): void => rmSync(file, { force: true });
  process.once('exit', unlock);
  return () => {
    process.off('exit', unlock);
    unlock();
  };
}
function isAlive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

export function buildIfChanged(file: string, args: string[], cwd: string, sources: unknown): void {
  const stamp = join(cwd, '.built');
  const key = createHash('sha256')
    .update(JSON.stringify([args, sources]))
    .digest('hex');
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === key) return;
  try {
    execFileSync(file, args, { cwd, stdio: 'pipe', env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1' } });
  } catch (error) {
    const { code, stdout, stderr } = error as { code?: string; stdout?: Buffer; stderr?: Buffer };
    if (code === 'ENOENT') throw new Error(`${file} was not found. The README says what has to be installed.`);
    throw new Error(`${file} ${args.join(' ')} failed:\n${`${String(stdout)}\n${String(stderr)}`.slice(-3000)}`);
  }
  writeFileSync(stamp, key);
}
const readTree = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => `${path}\n${readFileSync(path, 'utf8')}`);

function folderFor(id: ServerId, version: string, target: Target): string {
  const overrides = Object.entries(target.dependencies ?? {}).map(([name, range]) => `_${name}@${range}`);
  const dir = join(ROOT, 'installs', `${id}@${version}${overrides.join('')}`.replaceAll('/', '-'));
  mkdirSync(dir, { recursive: true });
  return dir;
}

function prepare(id: ServerId, spec: ServerSpec, version: string, target: Target, dir: string): Command {
  if (spec.runtime === 'node') {
    const main = spec.package ?? id;
    const dependencies = { ...spec.dependencies, ...target.dependencies, [main]: version };
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }));
    buildIfChanged(
      'npm',
      ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--legacy-peer-deps'],
      dir,
      dependencies,
    );
    cpSync(join(ROOT, 'servers/js/schema.mjs'), join(dir, 'schema.mjs'));
    cpSync(join(ROOT, `servers/js/${id}.mjs`), join(dir, 'server.mjs'));
    const installed = (name: string): string =>
      (JSON.parse(readFileSync(join(dir, 'node_modules', name, 'package.json'), 'utf8')) as { version: string })
        .version;
    return {
      file: 'node',
      args: ['server.mjs'],
      cwd: dir,
      version: installed(main),
      packages: Object.fromEntries(Object.keys(dependencies).map((name) => [name, installed(name)])),
    };
  }

  const sources = join(ROOT, 'servers', id);
  cpSync(sources, dir, { recursive: true });
  cpSync(SCHEMA, join(dir, 'schema.graphql'));
  const contents = [readTree(sources), readFileSync(SCHEMA, 'utf8')];
  const property = `${spec.buildVersionProperty}=${version}`;
  if (spec.runtime === 'dotnet') {
    buildIfChanged(DOTNET, ['build', '-c', 'Release', '-o', 'out', `-p:${property}`], dir, contents);
    return { file: DOTNET, args: ['out/Server.dll'], cwd: dir, version };
  }
  buildIfChanged(MVN, ['-q', '-B', 'package', `-D${property}`], dir, contents);
  return { file: 'java', args: ['-jar', 'target/server.jar'], cwd: dir, version };
}

export async function withServer<T>(
  id: ServerId,
  use: (server: Running) => Promise<T>,
  target: Target = {},
): Promise<T> {
  const spec = specOf(id);
  const dir = folderFor(id, target.version ?? spec.version, target);
  const unlock = lock(dir);
  try {
    return await run(id, spec, prepare(id, spec, target.version ?? spec.version, target, dir), use);
  } finally {
    unlock();
  }
}

async function run<T>(
  id: ServerId,
  spec: ServerSpec,
  { file, args, cwd, version, packages }: Command,
  use: (server: Running) => Promise<T>,
): Promise<T> {
  const port = await freePort();
  const child = spawn(file, args, {
    cwd,
    env: { ...process.env, PORT: String(port), SCHEMA, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const kill = (): unknown => child.kill('SIGKILL');
  process.once('exit', kill);
  let log = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk: Buffer) => (log = (log + String(chunk)).slice(-4000)));
  let failure: Error | undefined;
  child.on('error', (error) => (failure = error));

  const url = `http://127.0.0.1:${port}${spec.path}`;
  const answers = async (): Promise<boolean> => {
    try {
      const { json } = await send(url, { body: { query: '{ hello }' } });
      return (json as { data?: { hello?: string } } | undefined)?.data?.hello === 'world';
    } catch {
      return false;
    }
  };
  try {
    const deadline = Date.now() + START_TIMEOUT_MS;
    while (!(await answers())) {
      if (failure || child.exitCode !== null || child.signalCode !== null || Date.now() > deadline)
        throw new Error(`${id} ${version} did not start: ${failure?.message ?? log}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return await use({ url, version, ...(packages ? { packages } : {}) });
  } finally {
    process.off('exit', kill);
    kill();
  }
}
