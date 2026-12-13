'use strict';
// Invented cases. No exported records. Each call builds independent state.
const Sample = (() => {
  function rules() {
    const definitions = [
      ['I6','Do not contact'], ['I7','Competitor'], ['I1','Customer'],
      ['Z2','Layoffs',{days:30,warn_days:60}], ['Z1','Company family',{days:365}],
      ['I9','Upcoming meeting',{days:7}], ['I2','Open deal'], ['I3','Account owner'],
      ['I8','Partner'], ['W1','Former customer employee'], ['W2','Shared workplace'],
      ['I4','Recent contact',{days:14}], ['I5','Declined',{days:90}],
      ['Z6','Account fit',{employees:[200,5000],industries:['software']}],
      ['Z7','Role check'], ['E1','Adverse news',{days:7,breach_days:30}],
      ['Z5','Buying interest',{min_score:70,topics:['Analytics']}],
      ['G1','Contract award',{days:30}], ['W3','Shared investor'],
      ['Z3','New leader',{days:90}], ['Z4','Funding',{days:90}], ['Z8','Hiring',{days:60}]
    ];
    return definitions.map(([id,label,param={}])=>({
      id,label,param,enabled:true,source:({Z:'zoominfo',W:'zoominfo+sample',
        G:'public+zoominfo',I:'sample',E:'news'})[id[0]]
    }));
  }

  function build() {
    const names = [
      'Kitebay','Mistledger','Tidefern','Oakspindle','Brasspool','Skythimble',
      'Mothmill','Fogloom','Pierglass','Finchdrop','Yarrowgrid','Ashfable',
      'Lilacmeter','Flintjar','Maplefoil','Pinefold','Driftmint',
      'Lumenfold','Glimmerdock','Clayorbit','Duskrelay','Juniperbell','Siltmark',
      'Ridgethread','Lakepetal','Irisbarge','Copperlyre','Thornquay','Moonplank',
      'Sandcrane','Violetkiln',
      'Reedvale','Foamquill','Wrenforge','Elmroost','Sundialfen','Birchflume',
      'Larchtide','Mossdrift','Altoleap','Berylmark','Breezeloft','Oatwheel',
      'Tinmeadow','Emberloom','Mallowpeak','Teakreef','Hazelcomet','Larkstitch','Opalfield'
    ];
    const role='VP Finance';
    const companies=names.map(name=>({
      name,domain:name.toLowerCase()+'.example',industry:'Software',employees_n:820,
      crm:{status:'none',sample:true},zi:{scoops:[],role_counts:{[role]:1},family:{}}
    }));
    const company=i=>companies[i-1];
    const domain=i=>company(i).domain;
    const zi=i=>company(i).zi;
    const batch={contacts:companies.map(({domain,name},i)=>({
      id:'D'+String(i+1).padStart(2,'0'),domain,role,channel:'email',
      sender:['Agent','Rep','Sequence'][i%3],
      draft:i===0?'As an independent team, how does Kitebay forecast demand? Could we compare notes?':
        ['Would a reporting walkthrough help','How do you plan for next quarter','Could we compare forecasting methods'][i%3]+
        ' at '+name+'? I can share a short example.'
    }))};
    // Internal context. D18 to D31 stop without any simulated external signals.
    function account(i,status,owner,deal) {
      company(i).crm={status,owner,sample:true,...(deal?{deal}:{})};
    }
    account(18,'customer','Lumenfold account manager');
    account(19,'competitor');
    account(20,'open_deal','East deal owner','Pilot');
    account(21,'owned','West account owner');
    account(22,'partner','Channel lead');
    const dnc=[{domain:domain(23),role},{domain:domain(30)}];
    const calendar=[24,29].map(i=>({domain:domain(i),date:'2026-12-15',teammate:'Field lead'}));
    const touches=[25,26,27,28].map((i,j)=>({domain:domain(i),role,by:'Field rep',
      channel:['call','linkedin','email','email'][j],date:'2026-12-08',
      outcome:i===27?'replied_not_interested':'sent'}));
    account(29,'open_deal','Pilot lead','Trial');
    account(30,'customer','Renewals lead');
    company(31).news=[{date:'2026-12-10',headline:'Service outage disrupts reporting',publisher:'Sample wire'}];

    // External context. A dated agreement and current parent are distinct facts.
    zi(1).family={event:'agreement',acquired_by_domain:domain(18),acquired_by:'Lumenfold',
      acquired_on:'2026-12-02',scoop_text:'Agreement to acquire Kitebay.',
      parent_domain:domain(18),parent:'Lumenfold'};
    zi(2).family={parent_domain:domain(19)};
    zi(3).family={ultimate_parent_domain:domain(18)};
    for(const i of [4,5]) zi(i).scoops.push({type:'layoffs',date:'2026-12-05'});
    company(6).public_records=[{type:'warn',source:'Sample WARN',entity:'Skythimble Works',
      figure:'105 positions',state:'Oregon',date:'2026-12-01',effective:'2027-01-10'}];
    for(const i of [7,8,9,23]) zi(i).intent=[{topic:'Analytics',score:78+i}];
    company(10).employees_n=90;
    for(const i of [11,12,13]) zi(i).role_counts[role]=0;
    for(const i of [14,15,16]) zi(i).people=[{role,employers:[{domain:i===16?'loamloop.example':domain(18),
      from:'2021-01',to:'2024-02',is_current:false}]}];
    const team=[{name:'Field lead',history:[{domain:'loamloop.example',company:'Loamloop',from:'2022-03',to:'2025-04'}]}];
    company(17).public_records=[{type:'breach_notice',source:'Sample state notice',date:'2026-12-01'}];

    // Reasons to personalize a cleared draft. These never cancel a stop.
    company(32).public_records=[{type:'federal_award',source:'Sample award',figure:'$180,000',
      agency:'Sample works office',amount:180000,date:'2026-12-03'}];
    for(const i of [18,33,34]) zi(i).scoops.push({type:'funding',amount:'$4M',
      investors:i===34?[]:['Pebblekite Fund'],date:'2026-11-01'});
    zi(35).scoops.push({type:'leadership',date:'2026-11-09',role:'CFO'});
    zi(36).scoops.push({type:'hiring',date:'2026-11-20',title:'Finance analyst'});
    return {as_of:'2026-12-12',freeze:{sample:true},labels:{crm:'Sample CRM · fictional records'},
      rules:rules(),companies,team,touches,calendar,dnc,batch};
  }

  function replay(t,after) {
    const data=structuredClone(t);
    const zi=data.companies.find(c=>c.domain==='kitebay.example').zi;
    const {event,acquired_by_domain,acquired_by,acquired_on,scoop_text}=zi.family;
    if(!scoop_text || event!=='agreement') throw Error('Missing fictional agreement');
    zi.family=after?{event,acquired_by_domain,acquired_by,acquired_on,scoop_text}:{};
    return data;
  }
  return {build,replay,rules};
})();
if(typeof module!=='undefined' && module.exports) module.exports=Sample;
