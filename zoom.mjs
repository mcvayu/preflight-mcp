// Optional single-domain context check. OAuth stays in the operator's stdio bridge.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import engine from './engine.js';
import sample from './sample.js';

const target='https://mcp.zoominfo.com/mcp';
export const liveTool={
  name:'live_parent_check',
  description:'Optional live ZoomInfo company enrichment. May consume credits. Checks one configured domain against a private parent map. Never grants approval.',
  inputSchema:{type:'object',additionalProperties:false,properties:{domain:{type:'string'}},required:['domain']},
  annotations:{readOnlyHint:true,openWorldHint:true,destructiveHint:false}
};

export async function bridge(work, launch=()=>spawn('mcp-remote',[target],{stdio:['pipe','pipe','inherit']})){
  const child=launch();
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
  const stream=lines[Symbol.asyncIterator]();
  let id=0;
  const timer=setTimeout(()=>child.kill(),90000);
  const failure=new Promise((_,reject)=>{
    child.once('error',reject);
    child.stdin.once('error',reject);
  });
  const send=message=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');
  async function rpc(method,params={}){
    send({id:++id,method,params});
    for(;;){
      const {value,done}=await Promise.race([stream.next(),failure]);
      if(done) throw Error('Disconnected');
      const msg=JSON.parse(value);
      if(msg.method==='ping' && msg.id!==undefined){send({id:msg.id,result:{}});continue}
      if(msg.method && msg.id===undefined) continue;
      if(msg.id!==id || msg.error || !msg.result || msg.result.isError) throw Error('Lookup failed');
      return msg.result;
    }
  }
  try{
    await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'preflight',version:'1.0.0'}});
    send({method:'notifications/initialized'});
    let cursor;
    for(let page=0;page<10;page++){
      const list=await rpc('tools/list',cursor?{cursor}:{});
      const tool=list.tools.find(t=>t.name==='enrich_companies');
      if(tool) return await work(tool,rpc);
      cursor=list.nextCursor;
      if(!cursor) break;
    }
    throw Error('Company enrichment unavailable');
  }finally{
    clearTimeout(timer);
    lines.close();
    child.stdin.end();
    child.kill();
  }
}

function field(value,path){
  if(typeof path!=='string') throw Error('Missing mapping');
  if(!path) return value;
  for(const key of path.split('.')){
    if(!value || !Object.hasOwn(value,key)) throw Error('Unknown field');
    value=value[key];
  }
  return value;
}
function domain(value){
  if(typeof value!=='string' || value.length>253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value)) throw Error('Invalid domain');
  return value.toLowerCase();
}

export async function parentCheck(args,config,connect=bridge){
  if(!args || Object.keys(args).length!==1) throw Error('Provide one domain');
  const requested=domain(args.domain);
  if(!config.allowed.includes(requested)) throw Error('Outside allowlist');
  return connect(async(tool,rpc)=>{
    const key=config.domainArgument;
    const prop=tool.inputSchema.properties?.[key];
    if(!prop || !['string','array'].includes(prop.type)) throw Error('Check domain argument');
    const response=await rpc('tools/call',{name:tool.name,arguments:{
      [key]:prop.type==='array'?[requested]:requested
    }});
    const payload=response.structuredContent??JSON.parse(response.content[0].text);
    const rows=field(payload,config.rows);
    if(!Array.isArray(rows)||rows.length!==1||domain(field(rows[0],config.domainField))!==requested)
      throw Error('Ambiguous company');
    const parent=domain(field(rows[0],config.parentField));
    if(parent===requested) throw Error('No distinct parent');
    const match=Object.hasOwn(config.parents,parent)?config.parents[parent]:null;
    const base={domain:requested,parent,live_lookup:true,source:'ZoomInfo Enrich Companies',
      checked_at:new Date().toISOString(),approved:false,sent:false,scope:'Parent context only'};
    if(!match) return {...base,decision:'hold',reason:'Parent needs human review.'};
    if(!['customer','competitor'].includes(match.status)||!match.owner?.trim()) throw Error('Check parent map');
    const row=engine.check({as_of:base.checked_at.slice(0,10),rules:sample.rules(),companies:[
      {domain:requested,zi:{family:{parent_domain:parent}}},{domain:parent,crm:match}
    ]},{domain:requested});
    if(row.winner!=='Z1'||!['hold','reroute'].includes(row.decision)) throw Error('No family decision');
    return {...base,decision:row.decision,route_to:row.route_to,reason:row.reason,winning_rule:row.winner};
  });
}

export async function live(args) {
  return parentCheck(args,JSON.parse(readFileSync(process.env.PREFLIGHT_PARENT_CONFIG,'utf8')));
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    await bridge(tool=>console.log(JSON.stringify({input:tool.inputSchema,output:tool.outputSchema},null,2)));
  }catch{
    console.error('No enrichment schema. Check your bridge, login and access.');
    process.exitCode=1;
  }
}
