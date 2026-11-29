// Keep local verification and CI on exactly the same test inventory.
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const { core, legacy } = JSON.parse(readFileSync(new URL('./test-inventory.json', import.meta.url), 'utf8'));
const actual = readdirSync(new URL('../tests/', import.meta.url)).filter(p => p.endsWith('.test.mjs')).map(p => 'tests/' + p).sort();
const listed = [...core, ...legacy].filter(p => p.startsWith('tests/')).sort();
if (new Set(listed).size !== listed.length || JSON.stringify(actual) !== JSON.stringify(listed)) {
  console.error('Test inventory mismatch: classify new tests in tools/test-inventory.json before running.');
  process.exit(1);
}
const mode = process.argv[2] ?? 'core';
if (!['core', 'legacy'].includes(mode)) process.exit(2);
const files = mode === 'core' ? core : legacy;
const result = spawnSync(process.execPath, ['--test', '--test-timeout=120000', ...files], { stdio: 'inherit' });
process.exit(result.status ?? 1);
