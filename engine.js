/* Preflight policy engine. Dates are UTC calendar days. */
'use strict';
const Preflight = (() => {
  const GROUPS = [
    ["hold", ["I6", "I7", "I1", "Z2", "Z1c"]],
    ["reroute", ["I9", "I2", "I3", "I8", "Z1", "W1", "W2"]],
    ["hold", ["I4", "I5", "Z6", "Z7", "E1"]],
    ["escalate", ["Z5"]],
    ["clear", ["G1", "W3", "Z3", "Z4", "Z8"]]
  ];
  const ZI_SOURCES = ["zoominfo", "zoominfo+sample", "public+zoominfo"];
  const FUNCTION_OF_ROLE = [
    ["\\bcfo\\b|chief financial|finance|controller|fp&a|accounting", "Finance"],
    ["\\bcio\\b|chief information|\\bit\\b|information technology|\\bdata\\b|analytics|\\bbi\\b|business intelligence|\\bcto\\b|engineering", "IT"],
    ["\\bcro\\b|chief revenue|revenue|revops|sales|growth", "Revenue"]
  ];
  const FUNCTION_OF_LEADER = {
    CFO: "Finance",
    CIO: "IT",
    CRO: "Revenue"
  };
  const HIRING_GROUPS = [
    ["\\bsales\\b|account executive|business development", "Sales"],
    ["\\bfinance\\b|financial (?:analyst|planning|reporting|operations|systems)|fp&a|controller|accounting|accountant|\\bcfo\\b|treasury|\\btax\\b", "Finance"],
    ["revenue operations|\\brevops\\b|sales operations|\\bcro\\b|gtm operations|go-to-market operations|deal desk", "Revenue operations"],
    ["marketing", "Marketing"],
    ["\\bdata\\b|analytics|analyst|business intelligence|\\bbi\\b|insights|data science", "Data and analytics"]
  ];
  const KIND = {
    Z1: "to your customers' new family members",
    Z1c: "into a competitor's new acquisition",
    Z2: "during layoffs",
    Z3: "generic notes to a new leader",
    Z4: "openers that missed the funding news",
    Z8: "openers that missed the hiring news",
    Z5: "hot accounts that belong with the AE",
    Z6: "outside your target profile",
    Z7: "to unverified roles",
    I1: "to your customers",
    I2: "into open deals",
    I3: "into another rep's accounts",
    I4: "double-touches",
    I5: "after a \"not interested\"",
    I6: "to the do-not-contact list",
    I7: "to competitors",
    I8: "around a partner",
    I9: "meeting requests to accounts a teammate meets this week",
    W1: "cold emails where your customer's alum could get a warm intro",
    W2: "cold emails where a teammate knows them",
    W3: "cold emails where an investor could introduce you",
    E1: "pitches during a bad week",
    G1: "openers that missed a new federal contract"
  };
  const KIND_ORDER = ["Z1", "Z1c", "Z2", "Z5", "Z6", "Z7", "W1", "W2", "E1", "I9", "I4", "I2", "I1", "I3", "I8", "I5", "I6", "I7", "G1", "W3", "Z3", "Z4", "Z8"];
  const CONSEQUENCE = {
    Z1: "Your account manager hears about it from the customer.",
    Z1c: "Your pitch lands inside a competitor's business.",
    Z2: "A cold pitch the week people were let go.",
    Z5: "A hot account gets a template instead of your account executive.",
    Z6: "Time spent on an account that doesn't fit what you sell.",
    Z7: "The target role needs verification.",
    I1: "Your customer gets a cold pitch for something they already pay for.",
    I2: "Two reps, one buyer, mixed messages mid-deal.",
    I3: "A teammate's account gets a second, uncoordinated voice.",
    I4: "The same buyer hears from you twice in a few days.",
    I5: "Someone who said no hears from you again.",
    I6: "A do-not-contact request gets broken.",
    I7: "Your pitch ends up with a competitor.",
    I8: "A partner hears a cold pitch instead of from their partner manager.",
    I9: "A cold meeting request lands days before your teammate's meeting.",
    W1: "A cold email burns the warm intro your customer could have made.",
    W2: "A cold email goes out when a teammate could call a former colleague.",
    E1: "A cheerful pitch lands in the middle of their bad week."
  };
  const VERB = {
    email: "emailed",
    linkedin: "messaged",
    call: "called"
  };
  const order=GROUPS.flatMap(([,ids])=>ids);
  const names={clear:'Cleared',reroute:'Rerouted',hold:'Held',escalate:'Escalated'};
  const channels={email:'Email',call:'Call',linkedin:'LinkedIn'};
  const params=r=>({...r.param});
  const needsZoom=r=>ZI_SOURCES.includes(r?.source);
  const active=(r,{zoom=true}={})=>!!r && (r.enabled===undefined || !!r.enabled) && (zoom || !needsZoom(r));
  const day=s=>Date.parse((s||'').slice(0,10)+'T00:00:00Z')/86400000;
  const plus=(s,n)=>new Date((day(s)+n)*86400000).toISOString().slice(0,10);
  const within=(s,end,n)=>!!s && day(end)>=day(s) && day(end)-day(s)<=n;
  const fmt=s=>['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+s.slice(5,7)-1]+' '+Number(s.slice(8,10));
  const weekday=s=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(day(s)*86400000).getUTCDay()];
  const asc=(a,b)=>a.date<b.date?-1:a.date>b.date?1:0;
  const desc=(a,b)=>asc(b,a);
  const ym=s=>(s||'').slice(0,7);
  const start=s=>ym(s)||'0000-01';
  const end=s=>!s || s.startsWith('pres')?'9999-12':ym(s);
  const overlaps=(a,b)=>start(a.from)<=end(b.to) && start(b.from)<=end(a.to);
  const group=(text,patterns)=>patterns.find(([rx])=>new RegExp(rx).test((text||'').toLowerCase()))?.[1];
  const includesAny=(s,terms)=>!terms?.length || terms.some(t=>(s||'').toLowerCase().includes(t.toLowerCase()));
  const cname=c=>c.name||c.domain;
  const source=(kind,label)=>({kind,label});
  const sample=label=>source('sample',label);
  const ziSource=label=>source('zoominfo',label);
  const official=r=>({kind:'public',label:r.source,url:r.url??null});
  const text=x=>x??'None';

  function context(tower) {
    const index=list=>new Map(list.map(c=>[c.domain,c]));
    const byStatus=status=>index(tower.companies.filter(c=>c.crm?.status===status));
    return {tower,companies:index(tower.companies),customers:byStatus('customer'),competitors:byStatus('competitor'),
      rules:new Map((tower.rules||[]).map(r=>[r.id,r]))};
  }

  function matches(ctx,contact,zoom) {
    const {tower,rules,companies,customers,competitors}=ctx;
    const {domain,role=''}=contact;
    const co=companies.get(domain)||{domain};
    const name=cname(co), zi=co.zi||{}, crm=co.crm||{}, owner=crm.owner??null;
    const recs=zoom && co.public_records || [], scoops=zi.scoops||[];
    const today=tower.as_of;
    const recent=(s,n)=>within(s.date,today,n);
    const param=id=>rules.get(id)?.param||{};
    const fired=[];
    function fire(key,reason,evidence,src,extra={}) {
      const rule=key==='Z1c'?'Z1':key;
      const policy=rules.get(rule);
      // E1's news and all internal checks run independently of the resolver.
      if(rule!=='I6' && !active(policy,{zoom:zoom||rule==='E1'||rule.startsWith('I')}))return;
      const decision=GROUPS.find(([,ids])=>ids.includes(key))[0];
      const records=extra.public_records||[];
      fired.push({rule,decision,reason,evidence,source:src,owner:null,hold_until:null,note:null,
        variant:key==='Z1c'?'acquired_by_competitor':null,public_records:records,
        needs_zoominfo:needsZoom(policy)||!!records.length,...extra,
        id:rule,flagKey:key,label:policy?.label||'Do not contact',sources:sourceLabels(rule,src,records)});
    }

    for(const d of tower.dnc||[])if(d.domain===domain && (!d.role || d.role===role))
      fire('I6','On the do-not-contact list, so hold. This one is permanent.',
        {list:'Do-not-contact',role:d.role||'whole company'},sample('List'));
    const st=crm.status, system=sample('Sample CRM'), account={crm:st,owner};
    if(st==='competitor')fire('I7',name+' is a competitor, so hold.',{crm:st},system);
    if(st==='customer')fire('I1',name+' is a customer, so hold. Ask the '+(owner||'account manager')+'.',account,system,{owner});
    if(st==='open_deal')fire('I2','Open deal ('+(crm.deal||'in progress')+'), so route to the '+text(owner)+'.',
      {...account,deal:crm.deal??null},system,{owner});
    if(st==='owned')fire('I3',text(owner)+' owns this account, so route it to them.',account,system,{owner});
    if(st==='partner')fire('I8',name+' is a partner, so route to the '+text(owner)+'.',account,system,{owner});
    const meeting=(tower.calendar||[]).filter(m=>m.domain===domain && within(today,m.date,param('I9').days??7)).sort(asc)[0];
    if(meeting)fire('I9',meeting.teammate+' already meets '+name+' on '+weekday(meeting.date)+' '+fmt(meeting.date)+
      ' (team calendar), so route to '+meeting.teammate+'.',{meeting},sample('Team calendar'),{owner:meeting.teammate});
    for(const id of ['I4','I5']){
      const decline=id==='I5', days=param(id).days??(decline?90:14);
      const touch=(tower.touches||[]).filter(t=>t.domain===domain && (t.outcome==='replied_not_interested')===decline && recent(t,days)).sort(desc)[0];
      if(!touch)continue;
      const hold_until=plus(touch.date,days);
      const action=decline?'The '+(touch.role||'contact')+' said "not interested"':
        (touch.by||'A teammate')+' '+(VERB[touch.channel]||'touched')+' the '+(touch.role||'account')+(touch.channel==='linkedin'?' on LinkedIn':'');
      fire(id,action+' on '+fmt(touch.date)+', so hold until '+fmt(hold_until)+'.',{touch},sample('Sequencer log'),{hold_until});
    }

    const fam=zi.family||{}, buyer=fam.acquired_by_domain;
    const acquired=buyer && within(fam.acquired_on,today,param('Z1').days??365);
    const verb=({agreement:'agreed to be acquired by',asset_purchase:'agreed to sell its business to'})[fam.event]||'was acquired by';
    const parents=[fam.parent_domain,fam.ultimate_parent_domain].filter(Boolean);
    const child=[...customers.values()].find(c=>c.zi?.family?.parent_domain===domain);
    const parent=index=>parents.map(d=>index.get(d)).find(Boolean);
    const cust=(acquired && customers.get(buyer))||parent(customers)||child;
    const related=cust||(acquired && competitors.get(buyer))||parent(competitors);
    if(related){
      const other=cname(related), am=related.crm.owner??null;
      const bought=acquired && buyer===related.domain;
      let ev,reason,variant;
      if(bought){
        ev={acquired_by:other,acquired_on:fam.acquired_on,scoop:fam.scoop_text??null};
        reason=name+' '+verb+' '+(cust?'your customer '+other:other+', a competitor,')+' on '+fmt(fam.acquired_on)+' (ZoomInfo Scoops)';
        if(cust){
          ev.parent=parents.includes(buyer)?other:'';
          if(ev.parent)reason+=', and ZoomInfo now lists '+other+' as its parent';
          variant='acquired_by_customer';
        }
      }else if(cust && !parent(customers)){
        ev={child:other};
        reason=name+' is the parent company of your customer '+other+' (ZoomInfo company hierarchy)';
        variant='parent_of_customer';
      }else{
        ev={parent:other};
        if(cust)ev.zoominfo_parent_record=fam.parent||'';
        reason=name+' is part of '+(cust?'your customer '+other:other+', a competitor')+' (ZoomInfo company hierarchy)';
        variant='part_of_customer';
      }
      reason+=cust?', so route to the '+(am||other+' account manager')+'.':', so hold.';
      const records=recs.concat(zoom && related.public_records||[]).filter(r=>['8-K','6-K'].includes(r.type) &&
        (!r.items?.length || r.items.some(x=>['1.01','2.01','6-K'].includes(x))) &&
        r.mentions?.some(x=>x.toLowerCase()===name.toLowerCase()));
      const pr=records[0];
      if(pr)reason+=' Also on file: '+text(pr.resolved_by?.zoominfo_name||pr.entity)+"'s "+pr.title+', '+fmt(pr.date)+'.';
      fire(cust?'Z1':'Z1c',reason,ev,ziSource(bought?'Scoops':'Firmographics'),
        {public_records:records,...(cust?{owner:am,variant}:{})});
    }

    const {days:p2=30,warn_days=60}=param('Z2');
    const lay=scoops.filter(s=>s.type==='layoffs' && recent(s,p2)).sort(asc)[0];
    const warn=recs.filter(r=>r.type==='warn' && recent(r,warn_days)).sort(asc), w=warn[0];
    if(lay||w){
      let why,hold_until;
      if(lay){
        hold_until=plus(lay.date,p2);
        why=name+' announced layoffs on '+fmt(lay.date)+' (ZoomInfo Scoops)';
        if(w)why+=' and filed a WARN notice on '+fmt(w.date)+' ('+w.source+')';
      }else{
        hold_until=w.effective?plus(w.effective,p2):plus(w.date,warn_days);
        const filed=(w.entity||'').replace(/\s+d\/?b\/?a\b.*$/i,'').trim()||'its legal name';
        why=name+' filed a WARN layoff notice in '+(w.state||'its state')+' on '+fmt(w.date)+' ('+(w.figure||'headcount not stated')+
          (w.effective?', effective '+fmt(w.effective):'')+', filed as '+filed+', which ZoomInfo resolves to '+name+')';
      }
      fire('Z2',why+', so hold until '+fmt(hold_until)+'.',lay?{scoop:lay}:{warn:w},
        lay?ziSource('Scoops'):source('public','WARN notice'),{hold_until,public_records:warn});
    }
    const icp=param('Z6'), employees=co.employees_n, industry=co.industry??null;
    if(Object.keys(icp).length && employees!=null){
      const [lo,hi]=icp.employees||[0,1e9], outside=employees<lo || employees>hi;
      if(outside||!includesAny(industry,icp.industries)){
        const why=outside?employees.toLocaleString('en-US')+' employees':'industry '+text(industry);
        fire('Z6',name+' is outside the target profile ('+why+') per ZoomInfo Firmographics, so hold.',{employees,industry,icp},ziSource('Firmographics'));
      }
    }
    if(zi.role_counts?.[role]===0)fire('Z7','ZoomInfo shows no '+role+' at '+name+' today (Contacts, count only), so hold and verify the contact.',
      {role,count:0},ziSource('Contacts'));
    const {min_score=70,topics}=param('Z5');
    const intent=(zi.intent||[]).filter(i=>(i.score||0)>=min_score && includesAny(i.topic,topics))
      .sort((a,b)=>(b.score||0)-(a.score||0)).slice(0,3);
    const top=intent[0];
    if(top)fire('Z5',name+' shows strong interest in '+top.topic+' (ZoomInfo Intent, score '+text(top.score)+'), so escalate to the account executive.',
      {intent},ziSource('Intent'),{owner:'Account executive'});

    const p3=param('Z3'), days=p3.days??90;
    const fn=group(role,p3.role_functions?.length?p3.role_functions:FUNCTION_OF_ROLE);
    const leaders=Object.keys(p3.leader_functions||{}).length?p3.leader_functions:FUNCTION_OF_LEADER;
    const same=x=>fn && leaders[x]===fn;
    const lead=scoops.filter(s=>s.type==='leadership' && recent(s,days) && same(s.role)).sort(desc)[0];
    const filings=recs.filter(r=>r.type==='8-K' && r.items?.includes('5.02') && recent(r,days) && r.roles?.some(same)).sort(desc);
    const filing=filings[0];
    if(lead||filing){
      const title=lead?lead.role:filing.roles.find(same), when=fmt((lead||filing).date);
      const cite=filing && filing.title.split(' (')[0];
      const src=lead?'ZoomInfo Scoops'+(filing?', '+when+', '+cite+' filed '+fmt(filing.date):''):cite+', '+when;
      fire('Z3',name+' named a new '+title+(lead && filing?'':' on '+when)+' ('+src+'). Check the appointment before personalizing.',
        {scoop:lead||null,filing:filing||null},lead?ziSource('Scoops'):source('public','SEC EDGAR'),
        {note:'New '+title+' since '+when+'. Personalize.',public_records:filings});
    }
    const funding=scoops.filter(s=>s.type==='funding');
    const fund=funding.filter(s=>recent(s,param('Z4').days??90)).sort(desc)[0];
    if(fund){
      const amount=(fund.amount?' '+fund.amount:'')+' on '+fmt(fund.date);
      fire('Z4',name+' raised'+amount+' (ZoomInfo Scoops). Consider referencing the growth plan.',
        {scoop:fund},ziSource('Scoops'),{note:'Raised'+amount+'.'});
    }

    const hist=zi.people?.find(h=>h.role===role);
    if(hist){
      const employers=hist.employers||[];
      const alum=employers.find(e=>!e.is_current && customers.has(e.domain) && e.domain!==domain);
      if(alum){
        const former=customers.get(alum.domain), past_employer=cname(former), until=ym(alum.to), am=former.crm.owner??null;
        fire('W1','The '+role+' at '+name+' was at your customer '+past_employer+' until '+(until.slice(0,4)||'recently')+
          ' (ZoomInfo employment history). Ask the '+(am||past_employer+' account manager')+' about an introduction.',
          {past_employer,until},ziSource('Contacts'),{owner:am});
      }
      teammates: for(const t of tower.team||[])for(const th of t.history||[]){
        const e=employers.find(x=>th.domain && th.domain===x.domain && overlaps(th,x));
        if(!e)continue;
        const from=[ym(th.from),ym(e.from)].sort()[1].slice(0,4);
        const to=[ym(th.to)||'9999',ym(e.to)||'9999'].sort()[0].slice(0,4).replace('9999','now');
        const years=from+' to '+to;
        fire('W2','Your teammate '+t.name+' worked at '+text(th.company)+' at the same time as the '+role+' at '+name+
          ' ('+years+" · ZoomInfo employment history and your team's histories), so route to "+t.name+' for a warm intro.',
          {teammate:t.name,company:th.company??null,years},ziSource('Contacts + sample team'),{owner:t.name});
        break teammates;
      }
    }
    investors: for(const sc of funding)for(const investor of sc.investors||[])for(const k of tower.companies){
      const rel=k.crm?.status;
      if(!['customer','partner'].includes(rel)||k.domain===domain)continue;
      const ks=k.zi?.scoops?.find(s=>s.type==='funding' && s.investors?.includes(investor));
      if(!ks)continue;
      const known='your '+rel+' '+cname(k);
      fire('W3',investor+' backs both '+name+' (ZoomInfo Scoops, '+fmt(sc.date)+') and '+known+' (ZoomInfo Scoops, '+fmt(ks.date)+'). Ask '+investor+' for an intro.',
        {investor,also_backs:cname(k)},ziSource('Scoops (funding)'),{note:'Ask '+investor+' (also backs '+known+') for an intro.'});
      break investors;
    }

    const {days:pe=7,breach_days=30}=param('E1');
    const news=(co.news||[]).filter(n=>recent(n,pe)).sort(desc)[0]||null;
    const notices=recs.filter(r=>(r.type==='breach_notice'||(r.type==='8-K'&&r.items?.includes('4.02'))) && recent(r,breach_days)).sort(desc);
    const record=notices[0];
    if(record && record.type==='8-K'){
      const hold_until=plus(record.date,breach_days);
      fire('E1',name+' filed a non-reliance notice on '+fmt(record.date)+'. Hold until '+fmt(hold_until)+'.',
        {record,news},official(record),{hold_until,public_records:notices});
    }else if(record){
      const hold_until=plus(record.date,breach_days);
      fire('E1',name+' filed a data breach notice with the '+(record.authority||'state attorney general')+' on '+
        fmt(record.date)+', so hold until '+fmt(hold_until)+'.',{record,news},official(record),{hold_until,public_records:notices});
    }else if(news){
      const hold_until=plus(news.date,pe);
      fire('E1',name+' made the news. "'+news.headline+'" ('+(news.publisher||'news')+', '+fmt(news.date)+', sample news), so hold until '+fmt(hold_until)+'.',
        {news},{kind:'web',label:'News',url:news.url??null},{hold_until});
    }
    const awards=recs.filter(r=>r.type==='federal_award' && recent(r,param('G1').days??30)).sort((a,b)=>(b.amount||0)-(a.amount||0)||asc(a,b));
    const award=awards[0];
    if(award){
      const win='won a '+award.figure+' federal contract';
      fire('G1',name+' '+win+' from the '+(award.agency||'federal government')+' on '+fmt(award.date)+' (sample award). Lead with the new work.',
        {award},{...official(award),label:'Federal awards'},{note:'Recent win · '+win+' on '+fmt(award.date)+'.',public_records:awards.slice(0,3)});
    }
    const p8=param('Z8'), groups=p8.role_groups?.length?p8.role_groups:HIRING_GROUPS, team=group(role,groups);
    const hires=scoops.filter(s=>s.type==='hiring' && recent(s,p8.days??60) && team && group(s.title,groups)===team).sort(desc);
    if(hires.length){
      const title=hires[0].title||'a new role', job=(/^[aeiou]/i.test(title)?'an ':'a ')+title;
      const when=fmt(hires[0].date);
      const more=hires.length>1?' (and '+(hires.length-1)+' more '+team.toLowerCase()+' openings)':'';
      fire('Z8',name+' is hiring '+job+more+' (ZoomInfo hiring Scoop, '+when+'). The '+team.toLowerCase()+' team is building out now, so lead with that.',
        {hiring:hires.slice(0,5),team},ziSource('Hiring'),{note:'Hiring '+job+' since '+when+'. The team is growing.'});
    }
    return fired.sort((a,b)=>order.indexOf(a.flagKey)-order.indexOf(b.flagKey));
  }

  function sourceLabels(rule,src,records){
    const labels=[src.kind==='zoominfo'?'ZoomInfo '+src.label:src.label];
    if(['Z1','W1','W3'].includes(rule))labels.push('Sample CRM');
    if(records.length)labels.push('ZoomInfo resolver');
    return labels;
  }
  function handoff(w,role,name,today){
    if(!w || !['reroute','escalate'].includes(w.decision))return null;
    const ev=w.evidence;
    let note="Our team had the "+role+' at '+name+" in today's batch. ";
    switch(w.rule){
      case 'Z1': note+=name+' has a family link or pending deal with '+(ev.acquired_by||ev.parent||ev.child||'your customer')+" (ZoomInfo). I held it for you. Your call on whether and how we reach out.";break;
      case 'I2': note+='I held it because of your open deal ('+(ev.deal||'in progress')+'). Want us to stay out, or send something on your behalf?';break;
      case 'I3': note+="It's your account, so I held it. Your call.";break;
      case 'I8': note+="They're a partner, so I held it for you. Your call on whether and how we reach out.";break;
      case 'I9': note+="You're meeting them on "+fmt(ev.meeting.date||today)+", so I held the email so it doesn't step on your meeting.";break;
      case 'W1': note+='They were at your customer '+ev.past_employer+' until '+ev.until.slice(0,4)+'. Would you make a warm intro?';break;
      case 'W2': note+='You overlapped with them at '+text(ev.company)+' ('+ev.years+'). Want to reach out yourself?';break;
      case 'Z5': note=name+' shows strong interest in '+ev.intent[0].topic+' (ZoomInfo Intent, score '+text(ev.intent[0].score)+
        "). Our team had the "+role+" in today's batch. I held the template so you can reach out yourself.";break;
    }
    return {to:w.owner,note};
  }
  function decisionFor(ctx,c,zoom,off){
    const {id,domain,role='',channel='email'}=c;
    const company=ctx.companies.get(domain)?.name||domain;
    const fired=matches(ctx,c,zoom);
    const without=zoom && (off||decisionFor(ctx,c,false));
    for(const f of fired)f.zi_only=zoom && f.needs_zoominfo && !without.fired.length;
    const w=fired[0], decision=w?.decision||'clear', winner=w?.rule||null, owner=w?.owner??null;
    const by=c.consequence_by_rule||{};
    const consequence=decision==='clear'?null:by[w.flagKey]||by[winner]||CONSEQUENCE[w.flagKey]||null;
    const sources=[...new Set(fired.flatMap(f=>f.sources))];
    if(!w){
      const enabled=id=>active(ctx.rules.get(id),{zoom});
      if([...ctx.rules.keys()].some(k=>k.startsWith('I')&&enabled(k)))sources.push('Sample CRM');
      if(enabled('Z7') && ctx.companies.get(domain)?.zi?.role_counts?.[role]>0)sources.push('Contacts');
      if(enabled('Z6') && ctx.companies.get(domain)?.employees_n!=null)sources.push('Firmographics');
    }
    const title={I1:'Account manager',I2:'Deal owner',I3:'Account owner',I8:'Partner manager',I9:'Meeting owner',
      Z1:'Account manager',W1:'Account manager',W2:'Teammate',Z5:'Account executive'}[winner];
    return {id,domain,company,role,channel,decision,winner,variant:w?.variant??null,
      reason:w?.reason||"No rule fired, so the draft cleared this check.",owner,hold_until:w?.hold_until??null,consequence,
      handoff:handoff(w,role,company,ctx.tower.as_of),kind:decision==='clear'?null:KIND[w.flagKey],
      zi_only:!!w?.zi_only,notes:fired.map(f=>f.note).filter(Boolean),fired,
      rule:winner,route_to:owner,destination:owner?[title,owner].filter(Boolean).join(' · '):'',sources,
      wouldSend:!!zoom && decision!=='clear' && without.decision==='clear'};
  }
  const check=(tower,c,{zoom=true}={})=>decisionFor(context(tower),c,zoom);
  function evaluate(tower,{zoom=true}={}){
    const ctx=context(tower);
    return tower.batch.contacts.map(c=>decisionFor(ctx,c,zoom));
  }
  const stopped=r=>r.decision!=='clear';
  const ids=list=>list.map(r=>r.id);
  const tally=list=>({count:list.length,ids:ids(list)});
  const noted=r=>!stopped(r) && r.notes.length && r.fired.every(f=>f.zi_only);
  const warmRules=['W1','W2','W3'];
  function impact(input){
    const rows=Array.isArray(input)?input:evaluate(input);
    const stops=rows.filter(stopped), sent=ids(stops.filter(r=>r.wouldSend));
    const prevented_by_rule={}, kinds=new Map();
    for(const {winner:rule,kind,variant} of stops){
      prevented_by_rule[rule]=(prevented_by_rule[rule]||0)+1;
      if(!kinds.has(kind))kinds.set(kind,{kind,rule,variant,count:0});
      kinds.get(kind).count++;
    }
    const rank=k=>KIND_ORDER.indexOf(k.variant==='acquired_by_competitor'?'Z1c':k.rule);
    const by_kind=[...kinds.values()].sort((a,b)=>rank(a)-rank(b));
    const breakdown=by_kind.map(x=>x.count+' '+x.kind).join(', ');
    const warm=rows.filter(r=>r.fired.some(f=>warmRules.includes(f.rule)));
    const by_rule=Object.fromEntries(warmRules.map(id=>[id,warm.filter(r=>r.fired.some(f=>f.rule===id)).length]));
    const pub=stops.filter(r=>r.fired[0].public_records.length);
    return {contacts:rows.length,not_cleared:stops.length,would_have_gone_out_without_zoominfo:sent.length,ids:sent,
      prevented_by_rule,by_kind,near_miss_line:stops.length+' of '+rows.length+' stopped · '+breakdown+'.',
      caught_only_by_zoominfo:tally(stops.filter(r=>r.zi_only)),caught_by_your_systems:tally(stops.filter(r=>!r.zi_only)),
      zoominfo_notes_on_clears:tally(rows.filter(noted)),
      public_records:{...tally(pub),line:pub.length+' catches came from public records ZoomInfo resolved to the right company.',
        go_now:ids(rows.filter(r=>r.winner==='G1'))},
      warm_paths:{...tally(warm),by_rule},
      headline:'Without ZoomInfo context, '+sent.length+' of these '+stops.length+' would have gone out.'};
  }
  function compare(data){
    const ctx=context(data), off=evaluate(data,{zoom:false});
    const on=data.batch.contacts.map((c,i)=>decisionFor(ctx,c,true,off[i]));
    const stats=impact(on);
    return {on,off,impact:stats,risky:on.filter(r=>r.wouldSend),internal:on.filter(r=>stopped(r)&&!r.zi_only),
      notes:on.filter(noted),headline:stats.headline};
  }
  return {check,evaluate,impact,compare,names,channels,active,needsZoom,params};
})();
if(typeof module!=='undefined' && module.exports)module.exports=Preflight;
