import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.mjs';
import {replayQuickExam,recordQuickExam} from '../server/quick-exam-idempotency.mjs';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const user={school_id:1,id:9},key='quick-exam-123456';
test('SQLite retry returns identical IDs without a second write; separate school/user/operation scopes',t=>{
 const db=openDb(':memory:'); t.after(()=>db.close());
 const payload={examId:1,classIds:[4],requestKey:key}; let writes=0;
 const run=(u=user,op='assign',data=payload)=>db.tx(()=>{const r=replayQuickExam(db,u,op,key,data,fail);return r.result??recordQuickExam(db,u,op,key,r,{ids:[++writes]});});
 assert.deepEqual(run(),{ids:[1]}); assert.deepEqual(run(),{ids:[1]}); assert.equal(writes,1);
 assert.throws(()=>run(user,'assign',{...payload,classIds:[5]}),{status:409});
 assert.deepEqual(run({...user,id:10}),{ids:[2]}); assert.deepEqual(run({...user,school_id:2}),{ids:[3]}); assert.deepEqual(run(user,'import'),{ids:[4]});
 assert.equal(db.get('SELECT COUNT(*) n FROM quick_exam_requests').n,4);
});
test('idempotency receipt rolls back atomically; optional keys preserve legacy operation',t=>{
 const db=openDb(':memory:');t.after(()=>db.close());
 assert.throws(()=>db.tx(()=>{const r=replayQuickExam(db,user,'import',key,{},fail);recordQuickExam(db,user,'import',key,r,{ids:[1]});throw Error('rollback');}),/rollback/);
 assert.equal(db.get('SELECT COUNT(*) n FROM quick_exam_requests').n,0);
 assert.equal(replayQuickExam(db,user,'import',null,{},fail),null);
 assert.throws(()=>replayQuickExam(db,user,'import','bad',{},fail),{status:400});
});

test('retry accepts reordered JSON object keys but rejects a reordered answer list',t=>{
 const db=openDb(':memory:');t.after(()=>db.close());
 const payload={examId:1,config:{title:'Đề Toán',options:[1,2,3]},classIds:[4]};
 const r=replayQuickExam(db,user,'assign',key,payload,fail);
 recordQuickExam(db,user,'assign',key,r,{ids:[21]});
 assert.deepEqual(replayQuickExam(db,user,'assign',key,{classIds:[4],config:{options:[1,2,3],title:'Đề Toán'},examId:1},fail).result,{ids:[21]});
 assert.throws(()=>replayQuickExam(db,user,'assign',key,{...payload,config:{...payload.config,options:[2,1,3]}},fail),{status:409});
});
