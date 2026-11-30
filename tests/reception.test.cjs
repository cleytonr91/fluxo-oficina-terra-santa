const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),ts=require('typescript');
function load(file,mocks={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(n=>mocks[n]??require(n),m,m.exports);return m.exports;}
const basic=load('src/lib/basic-flow.ts'),lib=load('src/lib/reception.ts',{'@/lib/basic-flow':basic});
const day=basic.localDay();
const base={id:'a',origin:'agendado',status:'ativo',currentLane:'preparacao_confirmada',appointmentDate:day,appointmentTime:'09:00',clientName:'Cliente teste'};
function setup(existing=base,prep=null){
 const writes=[],reads=[];
 const service=load('src/services/reception.ts',{'@/lib/basic-flow':basic,'@/lib/reception':lib,'@/lib/firebase/client':{getFirebaseDb:()=>({})},'firebase/firestore':{
 getDocs:async()=>({empty:true}),collection:(_,n)=>n,where:()=>({}),limit:()=>({}),query:()=>({}),doc:(...a)=>a.length===3?a.slice(1).join('/'):a[0]+'/audit',serverTimestamp:()=>'SERVER_TIME',
 runTransaction:async(_,cb)=>cb({get:async ref=>{reads.push(ref);const data=ref.startsWith('preparationPlans')?prep:existing;return{exists:()=>!!data,data:()=>data};},set:(...a)=>writes.push(a),update:(...a)=>writes.push(a)})
 }});return{service,writes,reads};
}
test('early arrival never jumps ahead of scheduled appointments',()=>{
 const first={...base,id:'nine',receptionArrivedAt:`${day}T08:55:00-03:00`};
 const second={...base,id:'ten',appointmentTime:'10:00',receptionArrivedAt:`${day}T08:00:00-03:00`};
 assert.deepEqual([second,first].sort(lib.receptionOrder).map(v=>v.id),['nine','ten']);
 const wait=lib.waitInfo(second,new Date(`${day}T09:00:00-03:00`).getTime());assert.equal(wait.label,'60:00');assert.equal(wait.tone,'normal');assert.equal(wait.early,true);
});
test('wait stops at receptionist start and survives a later reload',()=>{
 const v={...base,receptionArrivedAt:`${day}T09:00:00-03:00`,receptionStartedAt:`${day}T09:12:35-03:00`};
 assert.equal(lib.waitInfo(v,new Date(`${day}T10:00:00-03:00`).getTime()).label,'12:35');
 assert.equal(lib.waitInfo(v,Date.now()+86400000).label,'12:35');
});
test('late arrivals count alert from arrival, passants sort by arrival',()=>{
 const v={...base,receptionArrivedAt:`${day}T09:30:00-03:00`};
 assert.equal(lib.waitInfo(v,new Date(`${day}T09:35:00-03:00`).getTime()).tone,'normal');
 const rows=[{...v,id:'later',origin:'passante'},{...v,id:'earlier',origin:'passante',receptionArrivedAt:`${day}T09:20:00-03:00`}];
 assert.equal(rows.sort(lib.receptionOrder)[0].id,'earlier');
});
test('arrival is idempotent and cannot change production lane',async()=>{
 const action={kind:'arrive',consultant:'Luan',location:'sala'};
 const s=setup();await s.service.receptionAction('a',action,'user');assert.equal(s.reads.length,1);assert.equal(s.writes.length,2);assert.equal(s.writes[0][1].receptionArrivedAt,'SERVER_TIME');assert.equal(s.writes[0][1].currentLane,undefined);
 const duplicate=setup({...base,receptionArrivedAt:'saved'});await duplicate.service.receptionAction('a',action,'user');assert.equal(duplicate.writes.length,0);
 const moved=setup({...base,currentLane:'em_servico'});await assert.rejects(()=>moved.service.receptionAction('a',action,'user'));assert.equal(moved.writes.length,0);
});
test('consultant start requires arrival, writes separate reception timestamp',async()=>{
 const action={kind:'start',consultant:'Luan',location:'consultor'};
 const absent=setup();await assert.rejects(()=>absent.service.receptionAction('a',action,'user'));assert.equal(absent.writes.length,0);
 const arrived=setup({...base,receptionArrivedAt:'saved'});await arrived.service.receptionAction('a',action,'user');assert.equal(arrived.writes[0][1].receptionStartedAt,'SERVER_TIME');assert.equal(arrived.writes[0][1].attendanceStartedAt,undefined);
});
test('imported appointment is read inside the transaction before first arrival',async()=>{
 const prep={date:day,appointment:{client:'Teste',time:'09:00',phone:'',plate:'ABC1D23',chassi:'',model:'HB20',service:'Revisão',consultant:'Luan'},parts:{},workshop:{technician:'Wesley',roadTest:false}};
 const s=setup(null,prep);await s.service.receptionAction('a',{kind:'arrive',consultant:'Luan',location:'sala'},'user');assert.equal(s.reads.length,2);assert.equal(s.writes[0][1].clientName,'Teste');assert.equal(s.writes[0][1].currentLane,'preparacao_confirmada');
});
test('passant starts in reception, duplicate plate writes nothing',async()=>{
 const input={client:'Teste',phone:'',plate:'ABC1D23',model:'HB20',service:'Revisão',consultant:'Luan'};
 const s=setup(null);await s.service.receptionWalkIn(input,'user',[]);assert.equal(s.writes[0][1].currentLane,'preparacao_confirmada');assert.equal(s.writes[0][1].receptionArrivedAt,'SERVER_TIME');assert.equal(s.writes[0][1].promisedDeliveryAt,undefined);
 const conflict=setup(null);await assert.rejects(()=>conflict.service.receptionWalkIn(input,'user',[{...base,plate:'ABC-1D23'}]));assert.equal(conflict.writes.length,0);
 const repeated=setup(base);await assert.rejects(()=>repeated.service.receptionWalkIn(input,'user',[]));assert.equal(repeated.writes.length,0);
});
test('arrived customers are never classified as no-shows',()=>{
 const late=new Date(`${day}T12:00:00-03:00`);assert.equal(basic.isBasicNoShow(base,late),true);assert.equal(basic.isBasicNoShow({...base,receptionArrivedAt:`${day}T09:00:00-03:00`},late),false);
});
test('contact preserves original agenda and requires a valid requested date',async()=>{
 const s=setup();await s.service.receptionAction('a',{kind:'contact',outcome:'reagendar',note:'Cliente solicitou retorno',nextDate:day},'user');assert.equal(s.writes[0][1].appointmentDate,undefined);assert.equal(s.writes[0][1].receptionNextDate,day);
 const invalid=setup();await assert.rejects(()=>invalid.service.receptionAction('a',{kind:'contact',outcome:'reagendar',note:'',nextDate:''},'user'));assert.equal(invalid.writes.length,0);
});

test('reception offers active consultant choices without changing historical flow names',()=>{
 assert.equal(lib.receptionConsultants.includes('Cleverton'),false);
 assert.deepEqual(lib.receptionConsultants,['Eliane','Rosangela','Luan','Maicon']);
 assert.equal(basic.basicConsultants.includes('Cleverton'),true);
});
test('date subscription filters at database, caps reads and ignores callbacks after disposal',()=>{
 let callback,failCallback,stops=0;const result=[],errors=[];
 const service=load('src/services/reception.ts',{'@/lib/basic-flow':basic,'@/lib/reception':lib,'@/lib/firebase/client':{getFirebaseDb:()=>({})},'firebase/firestore':{
 collection:(_,name)=>name,where:(...args)=>({where:args}),limit:n=>({limit:n}),query:(...parts)=>parts,
 onSnapshot:(q,cb,fail)=>{assert.deepEqual(q,['vehiclesFlow',{where:['appointmentDate','==','2026-11-27']},{limit:301}]);callback=cb;failCallback=fail;return()=>stops++;}
 }});
 const stop=service.subscribeReceptionVehicles('2026-11-27',v=>result.push(v),e=>errors.push(e));
 callback({size:1,docs:[{id:'historical',data:()=>({...base,appointmentDate:'2026-11-27',status:'entregue'})}]});
 assert.equal(result[0][0].status,'entregue');
 callback({size:301,docs:[]});assert.equal(errors.length,1);assert.equal(result.length,1);
 stop();callback({size:0,docs:[]});failCallback(new Error('stale'));assert.equal(stops,1);assert.equal(result.length,1);assert.equal(errors.length,1);
});
