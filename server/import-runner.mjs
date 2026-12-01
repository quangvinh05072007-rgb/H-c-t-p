import { fork } from 'node:child_process';
let active = 0;

/** A native image decoder crash must never terminate the HTTP server. */
export function runImportFile(name, bytes, options = {}) {
  options.signal?.throwIfAborted();
  if (active >= 2) return Promise.reject(Object.assign(new Error('Máy chủ đang đọc đề khác. Hãy thử lại sau ít giây.'), { status: 429 }));
  active++;
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = fork(new URL('./import-worker.mjs', import.meta.url), [], {
        serialization: 'advanced', execArgv: ['--max-old-space-size=384'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
    } catch (error) { active--; reject(Object.assign(error, { status: 400 })); return; }
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true; active--; clearTimeout(timer); options.signal?.removeEventListener('abort', cancel);
      child.kill();
      if (error) reject(error); else resolve(result);
    };
    const cancel = () => finish(Object.assign(new Error('Đã hủy đọc đề.'), { status: 409 }));
    const timer = setTimeout(() => finish(Object.assign(new Error('Đọc đề quá thời gian cho phép. Hãy chia nhỏ file hoặc dùng bản Word.'), { status: 400 })), 120000);
    options.signal?.addEventListener('abort', cancel, { once: true });
    child.on('message', message => {
      if (message.progress) options.onProgress?.(message.progress);
      if (message.error) finish(Object.assign(new Error(message.error.message), message.error));
      else if (message.result) finish(null, message.result);
    });
    child.on('error', () => finish(Object.assign(new Error('Không đọc được file đề. Hãy kiểm tra hoặc chia nhỏ file.'), { status: 400 })));
    // The process may exit before the IPC channel has delivered its last message.
    child.on('close', () => { if (!settled) finish(Object.assign(new Error('Tiến trình đọc đề đã dừng. Hãy thử file nhỏ hơn hoặc bản Word.'), { status: 400 })); });
    child.send({ name, bytes, scanOcr: Boolean(options.scanOcr), pdfImages: Boolean(options.pdfImages) }, error => { if (error) finish(Object.assign(error, { status: 400 })); });
  });
}
