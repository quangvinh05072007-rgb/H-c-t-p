import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export function loadConfig() {
  const read = (filename) => {
    const file = path.join(root, filename);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  };
  return { ...read('config.json'), ...read('config.local.json') };
}

export function resolveDataDir(config) {
  return path.resolve(root, config.dataDir ?? 'data');
}

export function resolvePort(config) {
  return Number(process.env.PORT ?? config.port ?? 3000);
}
