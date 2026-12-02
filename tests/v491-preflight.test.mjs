import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { checkNode, readLaunchConfig, checkStorage, checkPort } from '../scripts/preflight.mjs';
test('launcher Node version and config precedence', t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'se-launch-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  checkNode('22.13.0');checkNode('24.0.0');assert.throws(()=>checkNode('22.12.0'));assert.throws(()=>checkNode('18.0.0'));
  fs.writeFileSync(path.join(root,'config.json'),JSON.stringify({port:4700,dataDir:'data'}));
  fs.writeFileSync(path.join(root,'config.local.json'),JSON.stringify({port:4800}));
  assert.deepEqual(readLaunchConfig(root,{}),{port:4800,dataDir:path.join(root,'data')});
  assert.equal(readLaunchConfig(root,{PORT:'4900'}).port,4900);
  assert.throws(()=>readLaunchConfig(root,{PORT:'x'}));
  checkStorage(path.join(root,'data'));
});
test('launcher rejects occupied port',async()=>{
  const s=net.createServer(); await new Promise(r=>s.listen(0,'0.0.0.0',r));
  const port=s.address().port;
  try { await assert.rejects(checkPort(port),/đang bận/); } finally { await new Promise(r=>s.close(r)); }
  await checkPort(port);
});
