import { importFile } from './importers.mjs';
const controller = new AbortController();
const send = message => { if (process.connected) process.send(message); };
process.on('message', async message => {
  if (message === 'cancel') { controller.abort(); return; }
  if (!message?.name) return;
  try {
    const result = await importFile(message.name, Buffer.from(message.bytes), {
      scanOcr: message.scanOcr, pdfImages: message.pdfImages, signal: controller.signal,
      onProgress: progress => send({ progress }),
    });
    process.send({ result }, () => process.exit(0));
  } catch (error) {
    process.send({ error: { message: error.message, status: error.status ?? 400, extra: error.extra } }, () => process.exit(0));
  }
});
