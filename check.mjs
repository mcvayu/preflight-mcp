import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
import engine from './engine.js';
import {load} from './preflight.mjs';
import {bridge,parentCheck} from './zoom.mjs';

const data=load();
const {on,off,risky}=engine.compare(data);
const stops=rows=>rows.filter(r=>r.decision!=='clear').length;
assert.deepEqual([on.length,stops(off),stops(on),risky.length],[50,14,31,17]);
assert.equal(new Set(on.map(r=>r.domain)).size,50);
assert.ok(on.every(r=>r.domain.endsWith('.example')));
assert.deepEqual(on.map(r=>r.fired[0]?.flagKey||'-').join(' '),
  'Z1 Z1c Z1 Z2 Z2 Z2 Z5 Z5 Z5 Z6 Z7 Z7 Z7 W1 W1 W2 E1 I1 I7 I2 I3 I8 I6 I9 I4 I4 I5 I4 I9 I6 E1 G1 W3 Z4 Z3 Z8'+' -'.repeat(14));
assert.ok(off.every(r=>r.fired.every(f=>!f.needs_zoominfo && !f.public_records.length)));
assert.deepEqual(on[22].fired.map(f=>f.id),['I6','Z5']);
assert.equal(on[24].hold_until,'2026-12-22');
assert.equal(on[5].hold_until,'2027-02-09');
for(const rule of data.rules){
  rule.enabled=false;
  const rows=engine.evaluate(data);
  if(rule.id==='I6')assert.equal(rows[22].winner,'I6');
  else assert.ok(!rows.some(r=>r.fired.some(f=>f.id===rule.id)));
  rule.enabled=true;
}
const config={allowed:['kitebay.example'],domainArgument:'domains',rows:'data',domainField:'domain',
  parentField:'parent.domain',parents:{'lumenfold.example':{status:'customer',owner:'Account lead'}}};
const args={domain:'kitebay.example'};
const row={domain:args.domain,parent:{domain:'lumenfold.example'}};
let rows=[row], calls=0;
// Simulate both sides of the stdio exchange without starting a network client.
const connect=work=>bridge(work,()=>{
  const proc=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),kill(){}});
  proc.stdin.on('data',chunk=>{
    const {id,method,params}=JSON.parse(chunk);
    if(!id)return;
    let result={};
    if(method==='tools/list')result={tools:[{name:'enrich_companies',inputSchema:{properties:{domains:{type:'array'}}}}]};
    if(method==='tools/call'){
      calls++;
      assert.deepEqual(params,{name:'enrich_companies',arguments:{domains:[args.domain]}});
      result={structuredContent:{data:rows}};
    }
    proc.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
  });
  return proc;
});
const check=()=>parentCheck(args,config,connect);
await assert.rejects(parentCheck({domain:'other.example'},config,connect));
assert.equal(calls,0);
const match=await check();
assert.equal(match.decision,'reroute');
assert.equal(match.approved,false);
config.parents[row.parent.domain].status='competitor';
assert.equal((await check()).decision,'hold');
config.parents={};
assert.equal((await check()).decision,'hold');
for(rows of [[],[row,row],[{domain:'other.example'}],[{domain:args.domain}]]){
  await assert.rejects(check());
}
console.log('PASS rules | '+data.rules.length+' rules | '+on.length+' drafts | off '+stops(off)+' | on '+stops(on)+' | difference '+risky.length+' | mock ZoomInfo only');
