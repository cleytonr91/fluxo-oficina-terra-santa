const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function load(file, mocks={}) {
  const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  const mod={exports:{}};
  new Function('require','module','exports',js)(n=>mocks[n]??require(n),mod,mod.exports);
  return mod.exports;
}
const domain=load('src/lib/basic-flow.ts');

test('ready indicators separate pending dates from actual deliveries in Sao Paulo',()=>{
 const day='2026-11-26';
 const ready=(id,date)=>({id,status:'ativo',currentLane:'preparacao_entrega',readyForDeliveryAt:date});
 const yesterday=ready('old','2026-11-26T02:59:00Z');
 const today=ready('new','2026-11-26T03:00:00Z');
 const unknown=ready('unknown',undefined);
 const delivered={...ready('delivered','2026-11-25T12:00:00Z'),status:'entregue',currentLane:'entregue',deliveredAt:'2026-11-26T12:00:00Z'};
 const list=[yesterday,today,unknown,delivered,{...today,id:'cancelled',status:'cancelado'},{...today,id:'back',currentLane:'em_servico'},today];
 const result=domain.deliveryIndicators(list,day);
 assert.deepEqual(result.previous.map(v=>v.id),['old']);
 assert.deepEqual(result.today.map(v=>v.id),['new']);
 assert.deepEqual(result.unknown.map(v=>v.id),['unknown']);
 assert.deepEqual(result.delivered.map(v=>v.id),['delivered']);
 const next=domain.deliveryIndicators(list,'2026-11-27');
 assert.deepEqual(next.previous.map(v=>v.id),['old','new']);
 assert.equal(next.today.length,0); assert.equal(next.delivered.length,0);
 assert.equal(domain.deliveryIndicators([{...today,status:'entregue',currentLane:'entregue',deliveredAt:'2026-11-26T12:00:00Z'}],day).today.length,0);
});

test('client WhatsApp links normalize Brazilian phones without database access',()=>{
 assert.equal(domain.clientWhatsappUrl('(79) 99999-1234'),'https://wa.me/5579999991234');
 assert.equal(domain.clientWhatsappUrl('+55 (79) 99999-1234'),'https://wa.me/5579999991234');
 assert.equal(domain.clientWhatsappUrl('(55) 99999-1234'),'https://wa.me/5555999991234');
 for(const phone of [undefined,'','null','1234','00000000000']) assert.equal(domain.clientWhatsappUrl(phone),undefined);
});

test('Maicon is available in both consultant lists without removing existing consultants',()=>{
 assert.deepEqual(domain.basicConsultants,['Cleverton','Eliane','Rosangela','Luan','Maicon']);
 const source=fs.readFileSync('src/app/fluxo/page.tsx','utf8');
 const fixed=JSON.parse(source.match(/const fixedConsultants = (\[[^;]+\]);/)[1]);
 assert.deepEqual(fixed,domain.basicConsultants);
});

test('no-show is local, after one hour, only today and never after receipt',()=>{
 const vehicle={id:'test',status:'ativo',currentLane:'preparacao_confirmada',origin:'agendado',appointmentDate:'2026-10-19',appointmentTime:'07:30',noShow:false};
 const at=time=>new Date('2026-10-19T'+time+':00-03:00');
 assert.equal(domain.isBasicNoShow(vehicle,at('08:30')),false);
 assert.equal(domain.isBasicNoShow(vehicle,at('08:31')),true);
 assert.equal(domain.isBasicNoShow({...vehicle,noShow:true},at('07:30')),false);
 for(const patch of [{attendanceStartedAt:at('08:00')},{currentLane:'aguardando_servico'},{status:'entregue'},{status:'cancelado'},{origin:'passante'},{vehicleImmobilized:true},{appointmentDate:'2026-10-18'},{appointmentDate:'2026-10-20'},{appointmentTime:'invalid'}])assert.equal(domain.isBasicNoShow({...vehicle,...patch},at('10:00')),false);
 assert.equal(vehicle.noShow,false);
 assert.deepEqual(domain.basicTargets(vehicle),['aguardando_servico']);
 const source=fs.readFileSync('src/components/basic-flow-board.tsx','utf8');
 assert.match(source,/filtered.filter\(v => isBasicNoShow\(v, now\)\)/);
 assert.doesNotMatch(source,/markVehicleNoShow|vehicle\.noShow|v\.noShow/);
});

test('priority uses later appointment or receipt; walk-ins use receipt only',()=>{
 const make=(id,appointmentTime,received,extra={})=>({id,status:'ativo',currentLane:'aguardando_servico',origin:'agendado',appointmentDate:'2026-10-16',appointmentTime,attendanceStartedAt:received,...extra});
 const early=make('early','10:00','2026-10-16T07:30:00-03:00');
 const onTime=make('onTime','07:30','2026-10-16T07:35:00-03:00');
 const late=make('late','07:30','2026-10-16T10:15:00-03:00');
 assert.deepEqual(domain.sortFlowLane([early,late,onTime],'2026-10-16').map(v=>v.id),['onTime','early','late']);
 assert.equal(domain.flowSequenceTime(early),Date.parse('2026-10-16T10:00:00-03:00'));
 assert.equal(domain.flowSequenceTime(make('walk','10:00','2026-10-16T07:30:00-03:00',{origin:'passante'})),Date.parse('2026-10-16T07:30:00-03:00'));
 assert.equal(domain.flowSequenceTime(make('missing','','2026-10-16T07:30:00-03:00')),Date.parse('2026-10-16T07:30:00-03:00'));
 assert.equal(domain.flowSequenceTime(make('old','23:00','2026-10-16T01:00:00-03:00',{appointmentDate:'2026-10-15'})),Date.parse('2026-10-16T01:00:00-03:00'));
});

test('immobilized chips only appear in their filter and return to their unchanged lane on release',()=>{
 const regular={id:'normal',status:'ativo',currentLane:'em_servico'};
 const held={id:'held',status:'ativo',currentLane:'em_servico',vehicleImmobilized:true};
 const noShow={id:'no-show',status:'ativo',currentLane:'preparacao_confirmada',noShow:true,vehicleImmobilized:true};
 const cancelled={id:'cancelled',status:'cancelado',vehicleImmobilized:true};
 const list=[regular,held,noShow,cancelled];
 assert.deepEqual(domain.visibleByImmobilization(list,false),[regular]);
 assert.deepEqual(domain.visibleByImmobilization(list,true),[held,noShow]);
 const released={...held,vehicleImmobilized:false};
 assert.deepEqual(domain.visibleByImmobilization([regular,released],false),[regular,released]);
 assert.deepEqual(domain.visibleByImmobilization([released],true),[]);
 assert.equal(released.currentLane,'em_servico');assert.equal(held.vehicleImmobilized,true);
 const source=fs.readFileSync('src/components/basic-flow-board.tsx','utf8');
 assert.match(source,/const visible = visibleByImmobilization\(/);
});

test('active and previous-day counts exclude immobilized chips and match visible items',()=>{
 const source=fs.readFileSync('src/components/basic-flow-board.tsx','utf8');
 const expression=source.match(/const active = ([^;]+);/)[1];
 const countable=new Function('filtered','noShows',`return ${expression};`);
 const previous=Array.from({length:15},(_,i)=>({id:String(i),status:'ativo',currentLane:'aguardando_servico',appointmentDate:'2026-12-10',vehicleImmobilized:i>=4}));
 const active=countable(previous,[]);
 assert.equal(active.length,4);
 assert.deepEqual(active,domain.visibleByImmobilization(previous,false));
 assert.equal(domain.visibleByImmobilization(previous,true).length,11);
 assert.match(source,/activeFlowBreakdown\(active, day\)/);
 assert.equal(domain.activeFlowBreakdown(active,'2026-12-11').origins.find(g=>g.id==='anteriores').items.length,4);
 const released=previous.map(v=>({...v,vehicleImmobilized:false}));
 assert.equal(countable(released,[]).length,15);
 const ready={...previous[0],currentLane:'preparacao_entrega',origin:'agendado',serviceLabel:'Revisão',readyForDeliveryAt:'2026-12-11T10:00:00-03:00'};
 const counted=countable([ready,{...previous[0],status:'entregue'},{...ready,vehicleImmobilized:true}],[]);
 assert.deepEqual(counted,[ready]);
 for(const groups of Object.values(domain.activeFlowBreakdown(counted,'2026-12-11')))assert.equal(groups.reduce((sum,g)=>sum+g.items.length,0),1);
 assert.equal(domain.deliveryIndicators(counted,'2026-12-11').today.length,1);
 assert.equal(countable([previous[0]],[previous[0]]).length,0);
});

test('origin and service breakdowns are exhaustive disjoint partitions of active vehicles',()=>{
 const day='2026-12-11';
 const inputs=[
  ['agendado',day,'Revisão e diagnóstico'],['passante',day,'Diagnóstico / Reparo'],
  ['passante','2026-12-10','Reparo e lavagem'],['agendado','2026-12-10','Embelezamento'],
  [undefined,day,'Ducha'],['passante',undefined,undefined],['agendado','2026-02-30','Recall'],
  ['agendado','2026-12-12','Lavagem'],['agendado',day,'REVISÃO 01'],
 ];
 const vehicles=inputs.map(([origin,appointmentDate,serviceLabel],i)=>({id:String(i),origin,appointmentDate,serviceLabel}));
 const original=JSON.stringify(vehicles);
 const result=domain.activeFlowBreakdown(vehicles,day);
 for(const groups of [result.origins,result.services]) {
  const ids=groups.flatMap(g=>g.items.map(v=>v.id));
  assert.equal(ids.length,vehicles.length);assert.equal(new Set(ids).size,vehicles.length);
  assert.deepEqual(ids.sort(),vehicles.map(v=>v.id).sort());
 }
 assert.equal(result.origins.find(g=>g.id==='anteriores').items.length,2);
 assert.equal(result.origins.find(g=>g.id==='origem_indefinida').items.length,4);
 assert.equal(result.services.length,4);
 assert.equal(result.services.find(g=>g.id==='reparo').items.length,3);
 assert.equal(result.services.find(g=>g.id==='revisao').items.length,2);
 assert.equal(JSON.stringify(vehicles),original);
 assert.equal(domain.activeFlowBreakdown([],day).services.length,4);
 assert.equal(domain.activeFlowBreakdown([],day).origins.length,3);
});

test('Recall and Combinado count only as repairs with exactly four service groups',()=>{
 const vehicles=['Recall','Combinado','RECALL / Revisão','Combinado Diagnóstico','Revisão 01','Diagnóstico','Embelezamento','Reparo Geral'].map((serviceLabel,i)=>({id:String(i),serviceLabel}));
 const services=domain.activeFlowBreakdown(vehicles,'2026-12-11').services;
 assert.deepEqual(services.map(g=>g.items.length),[1,1,5,1]);
 assert.deepEqual(services.map(g=>g.id),['revisao','diagnostico','reparo','embelezamento']);
});

test('lane order uses appointment before receipt and actual receipt afterwards',()=>{
 const make=(id,time,extra={})=>({id,currentLane:'preparacao_confirmada',appointmentDate:'2026-09-30',appointmentTime:time,...extra});
 const ids=items=>domain.sortFlowLane(items,'2026-09-30').map(v=>v.id);
 const late=make('late','10:00'),early=make('early','8:00');
 const input=[late,early];assert.deepEqual(ids(input),['early','late']);assert.equal(input[0],late);
 assert.deepEqual(ids([make('late','08:00',{currentLane:'em_servico',attendanceStartedAt:'2026-09-30T13:00:00Z'}),make('early','10:00',{currentLane:'em_servico',attendanceStartedAt:{seconds:Date.parse('2026-09-30T12:00:00Z')/1000}})]),['early','late']);
 assert.deepEqual(ids([make('missing','99:99'),make('valid','09:00')]),['valid','missing']);
 assert.deepEqual(ids([make('b',''),make('a','')]),['a','b']);
 assert.equal(domain.flowSequenceTime(make('walk','15:00',{origin:'passante',currentLane:'aguardando_servico',createdAt:new Date('2026-09-30T11:00:00Z')})),Date.parse('2026-09-30T11:00:00Z'));
 assert.deepEqual(ids([make('today','08:00',{currentLane:'em_servico'}),make('old','17:00',{currentLane:'em_servico',appointmentDate:'2026-09-29'})]),['old','today']);
});

test('waiting service alternates consultants in time-ordered rounds without mutating chips',()=>{
 const make=(id,consultantName,time,extra={})=>({id,consultantName,currentLane:'aguardando_servico',appointmentDate:'2026-12-07',appointmentTime:time,...extra});
 const list=[make('a1','Eliane','07:30'),make('a2','Eliane','07:40'),make('a3','Eliane','11:00'),make('b1','Luan','08:00'),make('b2','Luan','08:30'),make('c1','Maicon','09:00')];
 const original=JSON.stringify(list);
 const ids=items=>domain.sortFlowLane(items,'2026-12-07').map(v=>v.id);
 assert.deepEqual(ids(list),['a1','b1','c1','a2','b2','a3']);
 assert.equal(JSON.stringify(list),original);
 assert.deepEqual(ids(list.filter(v=>v.consultantName==='Eliane')),['a1','a2','a3']);
 assert.deepEqual(ids([make('a','Rosangela','07:00'),make('b',' ROSANGELA ','07:10'),make('c','Luan','08:00')]),['a','c','b']);
 assert.deepEqual(ids([make('a',undefined,'07:00'),make('b','  ','07:10'),make('c','Luan','08:00')]),['a','c','b']);
 assert.deepEqual(ids([make('a','Eliane','10:00',{attendanceStartedAt:'2026-12-07T07:00:00-03:00'}),make('b','Eliane','07:30',{attendanceStartedAt:'2026-12-07T10:30:00-03:00'}),make('c','Luan','11:00',{origin:'passante',createdAt:'2026-12-07T08:00:00-03:00'})]),['c','a','b']);
 assert.deepEqual(ids(list.map(v=>({...v,currentLane:'em_servico'}))),['a1','a2','b1','b2','c1','a3']);
 assert.deepEqual(ids([]),[]);
});

test('wash queue retains previous day, scheduled priority and simple wash as tie breaker',()=>{
 const make=(id,date,time,origin='agendado',washType='motor')=>({id,currentLane:'aguardando_lavagem',appointmentDate:date,appointmentTime:time,origin,washType});
 const list=[make('walk','2026-09-30','07:00','passante'),make('scheduled','2026-09-30','10:00'),make('old','2026-09-29','17:00','passante'),make('simple','2026-09-30','10:00','agendado','simples')];
 assert.deepEqual(domain.sortFlowLane(list,'2026-09-30').map(v=>v.id),['old','simple','scheduled','walk']);
});
test('future bookings appear immediately, separate from day operations, then join on their date',()=>{
 const today='2026-09-25', tomorrow='2026-09-26';
 const booking={id:'next',status:'ativo',currentLane:'preparacao_confirmada',appointmentDate:tomorrow,appointmentTime:'07:00'};
 const current={...booking,id:'current',appointmentDate:today,appointmentTime:'17:00'};
 const rows=[booking,current,{...booking,status:'cancelado'},{...booking,currentLane:'em_servico'}];
 const upcoming=domain.upcomingAppointments(rows,today,today);
 assert.deepEqual(upcoming,[booking]);
 assert.deepEqual(domain.basicFlowDayVehicles(rows.slice(0,2),today,today),[current]);
 assert.deepEqual(domain.sortFlowLane([...upcoming,current],today),[current,booking]);
 assert.deepEqual(domain.upcomingAppointments(rows,'2026-09-24',today),[]);
 assert.deepEqual(domain.upcomingAppointments(rows,tomorrow,today),[booking]);
 assert.deepEqual(domain.upcomingAppointments(rows,tomorrow,tomorrow),[]);
 assert.deepEqual(domain.basicFlowDayVehicles([booking,current],tomorrow,tomorrow),[booking]);
});
test('daily operations only include today appointments without hiding ongoing work',()=>{
 const today='2026-09-25';
 for(const date of ['2026-09-24','2026-09-26','',undefined]) {
  assert.equal(domain.isCurrentDayAppointment({currentLane:'preparacao_confirmada',appointmentDate:date},today),false);
 }
 assert.equal(domain.isCurrentDayAppointment({currentLane:'preparacao_confirmada',appointmentDate:today},today),true);
 assert.equal(domain.isCurrentDayAppointment({currentLane:'preparacao_confirmada',appointmentDate:'2026-09-24',noShow:true},today),false);
 for(const lane of ['aguardando_servico','em_servico','lavagem','preparacao_entrega']) {
  assert.equal(domain.isCurrentDayAppointment({currentLane:lane,appointmentDate:'2026-09-24'},today),true);
 }
 assert.equal(domain.localDay(new Date('2026-09-26T02:59:00Z')),today);
 assert.equal(domain.localDay(new Date('2026-09-26T03:00:00Z')),'2026-09-26');
});
function setup(saved={status:'ativo',currentLane:'aguardando_servico',washType:'simples'}) {
  const writes=[],listeners=[];let reads=0;
  const service=load('src/services/basic-flow.ts',{
    '@/lib/basic-flow':domain,'@/lib/firebase/client':{getFirebaseDb:()=>({})},
    'firebase/firestore':{
      collection:(_,name)=>name,doc:(...args)=>args.length===3?args.slice(1).join('/'):args[0]+'/event',
      limit:n=>({limit:n}),where:(...args)=>({where:args}),query:(...args)=>args,
      and:(...args)=>({and:args}),or:(...args)=>({or:args}),
      Timestamp:{fromDate:d=>d},serverTimestamp:()=> 'SERVER_TIME',
      onSnapshot:(q,...args)=>{const [cb,err]=typeof args[0]==='function'?args:args.slice(1);const entry={q,cb,err,stopped:false};listeners.push(entry);return()=>entry.stopped=true;},
      runTransaction:async(_,cb)=>cb({get:async()=>{reads++;return{exists:()=>!!saved,id:'v1',data:()=>saved};},set:(...args)=>writes.push(args),update:(...args)=>writes.push(args)})
    }
  });
  return {service,writes,listeners,reads:()=>reads};
}
const input={vehicleId:'v1',from:'aguardando_servico',to:'em_servico',actor:'Teste',actorId:'uid',technician:'Wesley',consultant:'Eliane',washType:'simples',promised:'',note:'',customerWaits:false,onTime:true,pending:false,nps:''};
test('ready timestamp shares the existing movement write budget for service and wash',async()=>{
 for(const lane of ['em_servico','lavagem']) {
  const s=setup({status:'ativo',currentLane:lane,washType:'nao',readyForDeliveryAt:'old'});
  await s.service.moveBasicVehicle({...input,from:lane,to:'preparacao_entrega'});
  assert.equal(s.reads(),1);assert.equal(s.writes.length,2);
  assert.equal(s.writes[0][1].readyForDeliveryAt,'SERVER_TIME');
 }
 const source=fs.readFileSync('src/components/basic-flow-board.tsx','utf8');
 assert.match(source,/v.status === "ativo" && !noShows.includes/);
});
test('date changes reuse active listener, reject stale callbacks and clean up',async()=>{
 const s=setup(), results=[], errors=[];
 const connection=s.service.createBasicFlowSubscription('2026-11-23',v=>results.push(v),e=>errors.push(e));
 const snapshot=(id,status='ativo')=>({size:1,docs:[{id,data:()=>({status})}]});
 s.listeners[0].cb(snapshot('active'));
 s.listeners[1].cb(snapshot('old','entregue'));
 connection.setDay('2026-11-23'); assert.equal(s.listeners.length,2);
 connection.setDay('2026-11-22'); assert.equal(s.listeners.length,3);
 assert.equal(s.listeners[0].stopped,false); assert.equal(s.listeners[1].stopped,true);
 s.listeners[0].cb(snapshot('updated')); assert.equal(results.length,1);
 s.listeners[1].cb(snapshot('stale','entregue')); s.listeners[1].err(new Error('stale'));
 assert.equal(results.length,1); assert.equal(errors.length,0);
 s.listeners[2].cb(snapshot('new','entregue'));
 assert.deepEqual(results.at(-1).map(v=>v.id),['updated','new']);
 connection.stop(); await new Promise(r=>setTimeout(r,1)); assert.ok(s.listeners.every(l=>l.stopped));
 s.listeners[0].cb(snapshot('late')); s.listeners[2].cb(snapshot('late','entregue'));
 connection.setDay('2026-11-21'); assert.equal(s.listeners.length,3); assert.equal(results.length,2);
 assert.equal(s.writes.length,0);
});

test('terminal listener errors never trigger automatic retries or new date queries',async()=>{
 const s=setup(); let emissions=0;
 const connection=s.service.createBasicFlowSubscription('2026-11-23',()=>emissions++,()=>{});
 s.listeners[0].err(new Error('permission-denied'));
 connection.setDay('2026-11-22');
 s.listeners[1].cb({size:0,docs:[]});
 assert.equal(s.listeners.length,2); assert.equal(emissions,0);
 connection.stop(); await new Promise(r=>setTimeout(r,1)); assert.ok(s.listeners.every(l=>l.stopped));
});

test('load opens exactly two bounded subscriptions and no writes; overflow blocks partial data',async()=>{
  const s=setup();let emitted=0,error='';
  const stop=s.service.subscribeBasicFlow('2026-09-25',()=>emitted++,e=>error=e.message);
  assert.equal(s.listeners.length,2);assert.equal(s.writes.length,0);assert.equal(s.reads(),0);
  assert.ok(s.listeners[0].q.some(x=>x.limit===301));assert.ok(s.listeners[1].q.some(x=>x.limit===101));
  s.listeners[0].cb({size:1,docs:[{id:'v1',data:()=>({status:'ativo'})}]});assert.equal(emitted,0);
  s.listeners[1].cb({size:0,docs:[]});assert.equal(emitted,1);
  s.listeners[0].cb({size:301,docs:[]});assert.match(error,/300/);assert.equal(emitted,1);
  s.listeners[0].cb({size:0,docs:[]});assert.equal(emitted,2,'recovers after relevant overflow clears');
  stop();await new Promise(r=>setTimeout(r,1));assert.ok(s.listeners.every(x=>x.stopped));
});
test('server filter excludes old appointments before the 301 limit, retaining future and ongoing work',()=>{
 const s=setup();const today='2026-10-13';let result;
 s.service.subscribeBasicFlow(today,data=>result=data,assert.fail,today);
 function matches(filter,v){
  if(filter.and)return filter.and.every(f=>matches(f,v));
  if(filter.or)return filter.or.some(f=>matches(f,v));
  const [field,op,value]=filter.where;return op==='>='?v[field]>=value:op==='=='?v[field]===value:value.includes(v[field]);
 }
 const filter=s.listeners[0].q.find(f=>f.and);
 const old=Array.from({length:400},(_,i)=>({id:'old'+i,status:'ativo',currentLane:'preparacao_confirmada',appointmentDate:'2026-10-12',noShow:true}));
 const keep=[{id:'today',status:'ativo',currentLane:'preparacao_confirmada',appointmentDate:today,noShow:true},
 ...['aguardando_servico','em_servico','orcamento_complementar','aguardando_lavagem','lavagem','preparacao_entrega'].map(currentLane=>({id:currentLane,status:'ativo',currentLane,appointmentDate:'2026-01-01',vehicleImmobilized:true}))];
 keep.push({id:'future',status:'ativo',currentLane:'preparacao_confirmada',appointmentDate:'2026-10-14'});
 const all=[...old,...keep,{id:'cancelled',status:'cancelado',currentLane:'em_servico'}];
 const selected=all.filter(v=>matches(filter,v)).slice(0,301);
 s.listeners[0].cb({size:selected.length,docs:selected.map(v=>({id:v.id,data:()=>v}))});
 s.listeners[1].cb({size:0,docs:[]});assert.deepEqual(result,keep);assert.equal(s.writes.length,0);
});
test('move reads one chip, writes vehicle and audit only',async()=>{
  const s=setup();await s.service.moveBasicVehicle(input);
  assert.equal(s.reads(),1);assert.equal(s.writes.length,2);
  assert.equal(s.writes[0][1].technicianName,'Wesley');
  assert.equal(s.writes[1][1].actorId,'uid');
});
test('stale movement, absent technician and invalid transitions write nothing',async()=>{
  for(const [saved,change] of [[{status:'ativo',currentLane:'lavagem'},{}],[{status:'ativo',currentLane:'aguardando_servico'},{technician:''}],[{status:'ativo',currentLane:'aguardando_servico'},{to:'entregue'}]]){
    const s=setup(saved);await assert.rejects(()=>s.service.moveBasicVehicle({...input,...change}));assert.equal(s.writes.length,0);
  }
});
test('receiving sets actual receipt, removes no-show and requires explicit promise',async()=>{
  const s=setup({status:'ativo',currentLane:'preparacao_confirmada'});
  await assert.rejects(()=>s.service.moveBasicVehicle({...input,from:'preparacao_confirmada',to:'aguardando_servico'}));
  assert.equal(s.writes.length,0);
  await s.service.moveBasicVehicle({...input,from:'preparacao_confirmada',to:'aguardando_servico',promised:'2026-09-25T17:00'});
  assert.equal(s.writes[0][1].attendanceStartedAt,'SERVER_TIME');assert.equal(s.writes[0][1].noShow,false);
});
test('delivery preserves post-service fields without touching parts collections',async()=>{
  const s=setup({status:'ativo',currentLane:'preparacao_entrega',technicianName:'Wesley'});
  await s.service.moveBasicVehicle({...input,from:'preparacao_entrega',to:'entregue',nps:'9',pending:true});
  assert.equal(s.reads(),1);assert.equal(s.writes.length,3);
  const vehicle=s.writes.find(x=>x[0]==='vehiclesFlow/v1')[1];assert.equal(vehicle.status,'entregue');assert.equal(vehicle.internalNps,9);assert.equal(vehicle.hasPendingIssue,true);
  assert.ok(s.writes.every(x=>!x[0].includes('part')));
});
test('lane permissions and existing advanced wash return are maintained',()=>{
  assert.equal(domain.canOperateBasic('estoquista','aguardando_servico'),false);
  assert.equal(domain.canOperateBasic('tecnico','aguardando_servico'),true);
  assert.equal(domain.canOperateBasic('consultor','preparacao_confirmada'),true);
  assert.equal(domain.canOperateBasic('lider_lavagem','lavagem'),true);
  assert.deepEqual(domain.basicTargets({currentLane:'lavagem',washingAdvanced:true,serviceCompleted:false}),['aguardando_servico']);
});

test('restored layout keeps active subscription across selected dates and defers startup',()=>{
 const source=fs.readFileSync('src/components/basic-flow-board.tsx','utf8');
 assert.equal((source.match(/createBasicFlowSubscription\(selectedDay.current/g)||[]).length,1);
 assert.match(source,/\[today, user\?\.uid\]/);
 assert.match(source,/connection.current\?\.setDay\(day\)/);
 assert.match(source,/window.clearTimeout\(timer\); connection.current\?\.stop\(\)/);
 assert.doesNotMatch(source,/getDocs|onSnapshot|subscribePart|subscribeFlowEvents|loadHyundaiPartsCatalog/);
 assert.match(source,/data-flow-mode="basic-restored"/);
});

test('requested road test requires explicit answer and reuses receipt writes', async()=>{
 const receive={...input,from:'preparacao_confirmada',to:'aguardando_servico',promised:'2026-10-20T17:00'};
 const missing=setup({status:'ativo',currentLane:'preparacao_confirmada',roadTestRequired:true});
 await assert.rejects(()=>missing.service.moveBasicVehicle(receive),/teste de rodagem/);
 assert.equal(missing.writes.length,0);
 for(const roadTestDone of [true,false]) {
  const s=setup({status:'ativo',currentLane:'preparacao_confirmada',roadTestRequired:true});
  await s.service.moveBasicVehicle({...receive,roadTestDone});
  assert.equal(s.reads(),1);assert.equal(s.writes.length,2);
  assert.equal(s.writes[0][1].roadTestDone,roadTestDone);
 }
 const optional=setup({status:'ativo',currentLane:'preparacao_confirmada',roadTestRequired:false});
 await optional.service.moveBasicVehicle(receive);
 assert.equal(Object.hasOwn(optional.writes[0][1],'roadTestDone'),false);
});

test('preparation and board share active query, route handoff reuses it and last release closes it',async()=>{
 const s=setup(),day=domain.localDay(),session='chief';let received=[];
 const board=s.service.createBasicFlowSubscription(day,()=>{},assert.fail,day,session);
 const stop=s.service.subscribeActiveFlow(day,session,rows=>received=rows,assert.fail);
 assert.equal(s.listeners.length,2,'active + delivered only, no third query');
 assert.throws(()=>s.service.activeFlowForPreparation(session),/Aguarde/);
 s.listeners[0].cb({size:1,metadata:{fromCache:true},docs:[{id:'a',data:()=>({currentLane:'em_servico'})}]});
 assert.throws(()=>s.service.activeFlowForPreparation(session),/Aguarde/,'cached data cannot authorize imports');
 s.listeners[0].cb({size:1,metadata:{fromCache:false},docs:[{id:'a',data:()=>({currentLane:'em_servico'})}]});
 assert.equal(s.service.activeFlowForPreparation(session)[0].id,'a');assert.equal(received[0].id,'a');
 board.stop();assert.equal(s.listeners[0].stopped,false);assert.equal(s.listeners[1].stopped,true);
 stop();const next=s.service.subscribeActiveFlow(day,session,()=>{},assert.fail);assert.equal(s.listeners.length,2);
 next();await new Promise(r=>setTimeout(r,1));assert.equal(s.listeners[0].stopped,true);assert.throws(()=>s.service.activeFlowForPreparation(session),/Aguarde/);
 assert.equal(s.reads(),0);assert.equal(s.writes.length,0);
});
test('shared active data is isolated by authenticated session',async()=>{
 const s=setup(),day=domain.localDay();const stop=s.service.subscribeActiveFlow(day,'a',()=>{},()=>{});
 s.listeners[0].cb({size:0,docs:[]});assert.deepEqual(s.service.activeFlowForPreparation('a'),[]);assert.throws(()=>s.service.activeFlowForPreparation('b'),/Aguarde/);
 s.listeners[0].err(new Error('permission-denied'));assert.throws(()=>s.service.activeFlowForPreparation('a'),/Aguarde/);stop();await new Promise(r=>setTimeout(r,1));
});
