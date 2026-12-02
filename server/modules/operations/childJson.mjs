import { spawn } from 'node:child_process';

// No shell. Bound execution time and output; never forward raw stderr to clients.
export function runChildJson(command, args, { input = Buffer.alloc(0), timeoutMs = 15000, maxBytes = 8 * 1024 * 1024, cwd } = {}) {
  return new Promise(resolve => {
    let child;
    try { child = spawn(command, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONIOENCODING: 'utf-8', OPENCV_IO_MAX_IMAGE_PIXELS: '20000000' } }); }
    catch { resolve({ ok: false, reason: 'spawn' }); return; }
    let settled = false, failure = null, size = 0;
    const chunks = [];
    const finish = result => { if (!settled) { settled = true; clearTimeout(timer); resolve(result); } };
    const abort = reason => { failure ??= reason; try { child.kill('SIGKILL'); } catch {} };
    const timer = setTimeout(() => abort('timeout'), timeoutMs);
    child.on('error', () => finish({ ok: false, reason: 'spawn' }));
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) abort('output_limit');
      else if (!failure) chunks.push(chunk);
    });
    child.stdout.on('error', () => abort('stream'));
    child.stderr.on('data', chunk => { size += chunk.length; if (size > maxBytes) abort('output_limit'); });
    child.stderr.on('error', () => abort('stream'));
    child.stdin.on('error', () => abort('stream'));
    child.on('close', code => {
      if (failure || code !== 0) return finish({ ok: false, reason: failure || 'exit' });
      try { finish({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); }
      catch { finish({ ok: false, reason: 'invalid_json' }); }
    });
    child.stdin.end(input);
  });
}
