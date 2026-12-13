import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {load,openStore} from './preflight.mjs';
import engine from './engine.js';
const kite={domain:'kitebay.example',role:'VP Finance'},reed={...kite,domain:'reedvale.example'};
const contacts=[kite,reed].map(x=>({...x,channel:'email'}));
const data=load();
const sample=data.batch.contacts.map(({domain,role,channel})=>({domain,role,channel}));
const server=fileURLToPath(new URL('./server.mjs',import.meta.url));
async function session(first){
  const child=spawn(process.execPath,[server],{env:{PREFLIGHT_DB:':memory:'},stdio:['pipe','pipe','inherit']});
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let count=0;
  async function rpc(method,params={}){
    const id=++count;
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    const message=JSON.parse((await lines.next()).value);
    assert.equal(message.id,id);assert.ok(message.result);return message.result;
  }
  async function call(name,args={},fail=false){
    const reply=await rpc('tools/call',{name,arguments:args});
    if(fail){assert.equal(reply.isError,true,name);return}
    assert.ok(!reply.isError,name);
    const r=reply.structuredContent;
    assert.deepEqual(JSON.parse(reply.content[0].text),r);
    assert.equal(r.sent,false);assert.equal(r.live_lookup,false);
    return r;
  }
  try{
    assert.equal((await rpc('initialize')).serverInfo.name,'preflight');
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    assert.deepEqual((await rpc('tools/list')).tools.map(t=>t.name),
      ['clearance_check','why','start_replay','replay_agreement','use_approval','reserve_recipient']);
    const reserve=requester=>call('reserve_recipient',{requester});
    const results=await Promise.all([reserve(first),reserve(first==='rep'?'agent':'rep')]);
    const [yes,no]=results;
    assert.ok(yes.granted&&!no.granted&&no.holder===first&&no.retry_at===yes.retry_at);
    assert.ok(no.reason.includes(first)&&no.reason.includes(no.retry_at));
    assert.ok(!sample.some(c=>c.domain===yes.recipient.domain&&c.role===yes.recipient.role));
    assert.equal((await reserve(first)).granted,false);
    if(first==='agent')return;
    const all=(await call('clearance_check',{contacts:sample})).results;
    for(const [i,r] of engine.evaluate(data).entries()){
      assert.equal(all[i].decision,r.decision);assert.deepEqual(all[i].chain,r.fired);
      assert.equal(!!all[i].approval_id,r.decision==='clear');
    }
    assert.equal((await call('why',kite)).chain[0].evidence.parent,'Lumenfold');
    const {replay_id}=await call('start_replay');
    const [a,b]=(await call('clearance_check',{contacts,replay_id})).results;
    assert.notEqual(a.approval_id,b.approval_id);
    const retry=r=>call('use_approval',{approval_id:r.approval_id});
    const same=await retry(a);
    assert.ok(same.approved&&same.decision==='clear'&&same.issued_version===a.evidence_version);
    assert.match(a.evidence_version,/^[0-9a-f]{64}$/);
    await call('replay_agreement',{replay_id});
    const changed=await retry(a);
    assert.equal(changed.status,'expired');assert.equal(changed.approved,false);
    assert.equal(changed.decision,'reroute');assert.equal(changed.route_to,'Lumenfold account manager');
    assert.equal(changed.handoff.note,'Should we include Kitebay in the rollout?');
    assert.equal(changed.approval_id,a.approval_id);assert.notEqual(changed.evidence_version,a.evidence_version);
    assert.equal(changed.chain[0].evidence.acquired_on,'2026-12-02');
    assert.equal(changed.chain[0].evidence.parent,'');
    assert.equal((await retry(b)).approved,true);
    assert.equal((await call('why',{...kite,replay_id})).decision,'reroute');
    assert.equal((await call('clearance_check',{contacts,replay_id})).results[0].approval_id,undefined);
    await call('start_replay');assert.equal((await retry(a)).approved,false);
    await call('use_approval',{approval_id:'missing'},true);
    await call('use_approval',{approval_id:a.approval_id,domain:reed.domain},true);
    await call('clearance_check',{contacts:[]},true);
    await call('accept_review',kite,true);
    await call('reserve_recipient',{requester:'unknown'},true);
    await call('why',{domain:'unknown.example',role:'VP Finance'},true);
    assert.equal((await call('clearance_check',{contacts:[{...contacts[0],role:'Unknown role'}]})).results[0].decision,null);
  }finally{
    const done=once(child,'exit');child.stdin.end();assert.equal((await done)[0],0);
  }
}
await session('rep');await session('agent');
let now=100;
const store=openStore({path:':memory:',now:()=>now,read:()=>data});
const api=store.call;
assert.equal(api('reserve_recipient',{requester:'rep'}).granted,true);
now+=60000;assert.equal(api('reserve_recipient',{requester:'agent'}).granted,true);
const r=api('why',kite);
const edit={...kite,version:r.evidence_version,question:'Should Kitebay join phase two?',reviewer:'rep'};
assert.equal(r.accepted_review,null);
assert.throws(()=>api('accept_review',edit));
assert.throws(()=>api('accept_review',{...edit,version:'old'},true));
api('accept_review',edit,true);
assert.equal(api('why',kite).accepted_review.question,edit.question);
const issued=api('clearance_check',{contacts}).results[1];
const zi=data.companies.find(c=>c.domain===reed.domain).zi;
zi.role_counts['VP Finance']++;
const changed=api('use_approval',{approval_id:issued.approval_id});
assert.equal(changed.approved,false);assert.equal(changed.decision,'clear');
zi.role_counts['VP Finance']--;
assert.equal(api('use_approval',{approval_id:issued.approval_id}).approved,false);
store.close();
console.log('PASS MCP stdio | all 50 | unchanged retry | expiry | Reedvale control | both orders | TTL | why | local edit | invalid inputs');
