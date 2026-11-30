import { importFile } from './importers.mjs';
const controller = new AbortController();
const send = message => { if (process.connected) process.send(message); };
function finish(message) {
  if (!process.connected) return;
  process.send(message, error => {
    if (error) process.exitCode = 1;
    if (process.connected) process.disconnect();
  });
}
process.on('message', async message => {
  if (message === 'cancel') { controller.abort(); return; }
  if (!message?.name) return;
  try {
    const result = await importFile(message.name, Buffer.from(message.bytes), {
      scanOcr: message.scanOcr, pdfImages: message.pdfImages, signal: controller.signal,
      onProgress: progress => send({ progress }),
    });
    finish({ result });
  } catch (error) {
    finish({ error: { message: error.message, status: error.status ?? 400, extra: error.extra } });
  }
});
