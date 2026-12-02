import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChildJson } from '../server/modules/operations/childJson.mjs';
const run = (code, options) => runChildJson(process.execPath, ['-e', code], options);
test('child JSON normal result and input', async () => {
  const r = await run("let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>console.log(JSON.stringify({s})))", {input:Buffer.from('abc')});
  assert.deepEqual(r,{ok:true,value:{s:'abc'}});
});
test('missing binary and malformed or nonzero child are safe', async () => {
  assert.equal((await runChildJson('nonexistent-smartexam-omr-491', [])).ok,false);
  assert.equal((await run("console.log('not-json')")).reason,'invalid_json');
  assert.equal((await run("console.log('{}');process.exit(3)")).reason,'exit');
});
test('child timeout, oversized output and early stdin close are contained', async () => {
  assert.equal((await run('setInterval(()=>{},1000)',{timeoutMs:100})).reason,'timeout');
  assert.equal((await run("console.log('x'.repeat(65536))",{maxBytes:128})).reason,'output_limit');
  assert.equal((await run('process.exit(2)',{input:Buffer.alloc(2*1024*1024)})).ok,false);
});
