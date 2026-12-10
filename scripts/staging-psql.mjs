import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const sqlPaths = process.argv.slice(2).map((path) => resolve(repoRoot, path));
if (sqlPaths.length === 0 || sqlPaths.some((path) => !path.startsWith(repoRoot + sep))) {
  throw new Error('Pass SQL files inside this repository.');
}

const sql = sqlPaths.map((path) => readFileSync(path, 'utf8')).join('\n');
const result = execFileSync(
  'ssh',
  [
    '-i',
    resolve(repoRoot, 'ssh-key-2026-08-30.key'),
    'ubuntu@ssh.arecofix.com.ar',
    'docker exec -i supabase-staging-db psql -v ON_ERROR_STOP=1 -U postgres -d test_stock_rpc',
  ],
  { input: sql, encoding: 'utf8' },
);
process.stdout.write(result);
