import sample from './sample.js';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import engine from './engine.js';


const database = fileURLToPath(new URL('./preflight.sqlite', import.meta.url));
export const recipient = {domain:'reedvale.example', role:'Director of Finance', channel:'email', id:'fictional-reed'};
const text = {type:'string',pattern:'\\S'};
const obj = (properties, required=Object.keys(properties)) =>
  ({type:'object',properties,required,additionalProperties:false});
const identity = {domain:text,role:text};
const contact = obj({...identity,channel:{type:'string',enum:['email','linkedin','call']}});
const scenario = {replay_id:text};
const definitions = [
  ['clearance_check','Check frozen sample drafts in order. Only cleared drafts get local approval IDs. Optional replay_id selects a separate replay.',
    obj({contacts:{type:'array',items:contact,minItems:1,maxItems:50},...scenario},['contacts'])],
  ['why','Read ordered evidence, routing and any locally accepted April review. Uses the fictional sample by default.',
    obj({...identity,...scenario},['domain','role'])],
  ['start_replay','Create a separate sample replay before the Dec 2 Kitebay agreement.',obj({})],
  ['replay_agreement','Apply the fictional Dec 2 agreement to this replay only. Cannot rewind an issued approval.',obj(scenario)],
  ['use_approval','Recheck the exact approved draft against current local evidence. Reject changed evidence. Never sends.',obj({approval_id:text})],
  ['reserve_recipient','Request the single fictional Reedvale Director of Finance outside the batch for one minute.',
    obj({requester:{type:'string',enum:['rep','agent']}})]
];
export const tools = definitions.map(([name,description,inputSchema])=>({name,description,inputSchema,
  annotations:{readOnlyHint:name==='why',destructiveHint:false,openWorldHint:false}}));
function valid(s,v){
  if(s.type==='object')return v && typeof v==='object' && !Array.isArray(v) &&
    s.required.every(k=>Object.hasOwn(v,k)) &&
    Object.keys(v).every(k=>Object.hasOwn(s.properties,k)&&valid(s.properties[k],v[k]));
  if(s.type==='array')return Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>valid(s.items,x));
  return typeof v==='string' && v.length<=180 && v.trim() && (!s.enum||s.enum.includes(v));
}
export function load(){
  const t=sample.build();
  if(!t.freeze?.sample || t.batch.contacts.length!==50 || !t.rules.length ||
    t.companies.length!==new Set(t.companies.map(c=>c.domain)).size)throw Error('Missing sample');
  return t;
}
const find=(t,domain)=>t.companies.find(c=>c.domain===domain);
export const replay=sample.replay;
function digest(value){
  const canonical=JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  return createHash('sha256').update(canonical).digest('hex');
}
function evaluate(t,c){
  const row=engine.check(t,c);
  const related=key=>(t[key]||[]).filter(x=>x.domain===c.domain);
  const evidence_version=digest({account:find(t,c.domain),draft:c,rules:t.rules,as_of:t.as_of,
    calendar:related('calendar'),touches:related('touches'),dnc:related('dnc'),fired:row.fired});
  const expansion=c.domain==='kitebay.example' && row.winner==='Z1' && row.decision==='reroute' &&
    row.fired[0].evidence.acquired_by==='Lumenfold';
  const handoff=expansion?{to:row.owner,note:'Should we include Kitebay in the rollout?',agenda:'April · Sample Lumenfold review'}
    :row.handoff;
  return {domain:c.domain,role:c.role,channel:c.channel,decision:row.decision,reason:row.reason,
    winning_rule:row.winner,fired_rules:row.fired.map(f=>f.id),chain:row.fired,sources:row.sources,
    evidence:row.fired.map(({id,sources,evidence})=>({id,sources,evidence})),
    hold_until:row.hold_until,route_to:row.route_to,notes:row.notes,consequence:row.consequence,handoff,evidence_version};
}
function lookup(t,input){
  const domain=input.domain.trim().toLowerCase();
  const c=t.batch.contacts.find(c=>c.domain===domain && c.role.toLowerCase()===input.role.trim().toLowerCase()
    && (!input.channel||input.channel===c.channel));
  if(c)return evaluate(t,c);
  return {decision:null,error:find(t,domain)?'unknown_draft':'unknown_domain',reason:'No matching sample draft. Do not contact.'};
}

export function openStore({path=process.env.PREFLIGHT_DB||database,read=load,now=Date.now}={}){
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, changed INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY, run TEXT, domain TEXT, role TEXT, channel TEXT,
      version TEXT, expired INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS review(version TEXT PRIMARY KEY, question TEXT, reviewer TEXT);
    CREATE TABLE IF NOT EXISTS holds(recipient TEXT PRIMARY KEY, holder TEXT, until_ms INTEGER);`);
  const query=(sql,...args)=>db.prepare(sql).get(...args);
  const write=(sql,...args)=>db.prepare(sql).run(...args);
  function execute(name,a){
    const current=read();
    let run=a.replay_id, prior;
    if(name==='use_approval'){
      prior=query('SELECT * FROM approvals WHERE id=?',a.approval_id);
      if(!prior)throw Error('Unknown approval');
      run=prior.run;
    }
    if(name==='start_replay'){
      run=randomUUID();
      write('INSERT INTO runs VALUES(?,0)',run);
    }
    if(name==='replay_agreement')write('UPDATE runs SET changed=1 WHERE id=?',run);
    const state=run && query('SELECT changed FROM runs WHERE id=?',run);
    if(run&&!state)throw Error('Unknown replay');
    const t=run?replay(current,state.changed):current;
    const context={as_of:t.as_of,context:run?'Sample replay':'Fictional sample',
      live_lookup:false,crm:t.labels.crm,sent:false,...(run?{replay_id:run,agreement:!!state.changed}:{})};
    if(name==='start_replay'||name==='replay_agreement')return context;
    if(name==='clearance_check'){
      const results=a.contacts.map(item=>{
        const r=lookup(t,item);
        if(r.decision==='clear'){
          r.approval_id=randomUUID();
          write('INSERT INTO approvals(id,run,domain,role,channel,version) VALUES(?,?,?,?,?,?)',
            r.approval_id,run||null,r.domain,r.role,r.channel,r.evidence_version);
        }
        return r;
      });
      return {...context,results};
    }
    if(prior){
      const r=lookup(t,prior);
      const expired=!!prior.expired || prior.version!==r.evidence_version || r.decision!=='clear';
      if(expired)write('UPDATE approvals SET expired=1 WHERE id=?',prior.id);
      return {...context,...r,approval_id:prior.id,issued_version:prior.version,
        approved:!expired,status:expired?'expired':'cleared',
        ...(expired?{rejection:'Evidence changed. Approval rejected. Request fresh clearance.'}:{})};
    }
    if(name==='reserve_recipient'){
      if(t.batch.contacts.some(c=>c.domain===recipient.domain&&c.role===recipient.role))throw Error('In batch');
      const check=evaluate(t,recipient);
      if(check.decision!=='clear')return {...context,...check,granted:false};
      const time=now(), old=query('SELECT * FROM holds WHERE recipient=?',recipient.id);
      const granted=!old||old.until_ms<=time;
      const holder=granted?a.requester:old.holder, until=granted?time+60000:old.until_ms;
      if(granted)write('INSERT OR REPLACE INTO holds VALUES(?,?,?)',recipient.id,holder,until);
      const retry_at=new Date(until).toISOString();
      return {...context,recipient,fictional:true,requester:a.requester,granted,holder,retry_at,
        decision:granted?'clear':'hold',reason:granted?'First request. '+check.reason:
          'Reserved by '+holder+'. Try again at '+retry_at};
    }
    const r=lookup(t,a);
    if(r.error)throw Error('Unknown draft');
    if(r.handoff?.agenda){
      // Review belongs to the current account and draft, never to a browser tab.
      const version=r.evidence_version;
      if(name==='accept_review'){
        if(a.version!==version || !['rep','manager'].includes(a.reviewer) ||
          typeof a.question!=='string' || !/^[\p{L} ,’'?-]{3,180}$/u.test(a.question.trim()))
          throw Error('Invalid review');
        write('INSERT OR REPLACE INTO review VALUES(?,?,?)',version,a.question.trim(),a.reviewer);
      }
      r.accepted_review=query('SELECT question, reviewer FROM review WHERE version=?',version)||null;
    }else if(name==='accept_review')throw Error('No review');
    return {...context,...r};
  }
  function call(name,args={},browser=false){
    const tool=tools.find(t=>t.name===name);
    if(tool?!valid(tool.inputSchema,args):!(browser && name==='accept_review' &&
      args.domain==='kitebay.example'&&args.role==='VP Finance'&&!args.replay_id))throw Error('Invalid request');
    // A single writer serializes the check and grant across independent stdio and UI processes.
    db.exec('BEGIN IMMEDIATE');
    try{
      const result=execute(name,args);
      db.exec('COMMIT');
      return result;
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  return {call,close:()=>db.close()};
}
