const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const {PDFDocument}=require('pdf-lib');
const mod={exports:{}};
new Function('require','module','exports',ts.transpileModule(fs.readFileSync('src/lib/checklist-drive.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(require,mod,mod.exports);
const {readChecklist,saveChecklist}=mod.exports;
test('checklist reads only the signed-in profile and chip and respects denial',async t=>{
 const records={exports:{}};
 new Function('require','module','exports',ts.transpileModule(fs.readFileSync('src/lib/checklist-records.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(require,records,records.exports);
 const load=()=>records.exports.checklistRecords('demo','test-token','me','car');
 const root='projects/demo/databases/(default)/documents';
 const fetchMock=t.mock.method(global,'fetch',async(url,opts)=>{
   assert.equal(url,'https://firestore.googleapis.com/v1/'+root+':batchGet');
   assert.equal(opts.headers.Authorization,'Bearer test-token');
   const {documents}=JSON.parse(opts.body);
   assert.deepEqual(documents,[root+'/users/me',root+'/vehiclesFlow/car']);
   return Response.json([
     {found:{name:documents[1],fields:{plate:{stringValue:'ABC1D23'}}}},
     {found:{name:documents[0],fields:{active:{booleanValue:true},role:{stringValue:'consultor'},allowedPaths:{arrayValue:{}}}}}
   ]);
 });
 const {user,vehicle}=await load();
 assert.deepEqual(user,{active:true,role:'consultor',allowedPaths:[]});
 assert.equal(vehicle.plate,'ABC1D23');
 fetchMock.mock.mockImplementation(async()=>new Response(null,{status:403}));
 assert.deepEqual(await load(),{user:null,vehicle:null});
});
test('private upload verifies files, resumes partial saves and retrieves the completed PDF',async()=>{
 let folder,failed=false,created=0;
 const files=new Map();
 const drive=async(url,options={})=>{
   const params=new URL(url).searchParams;
   if(params.has('q')){
     const q=params.get('q');
     const name=q.match(/name='([^']+)'/)?.[1];
     const file=name?files.get(name):folder&&(!q.includes('complete')||folder.appProperties.complete==='yes')?folder:null;
     return Response.json({files:file?[file]:[]});
   }
   if(params.has('alt'))return new Response(files.get('Checklist.pdf').data);
   if(url.includes('/upload/')){
     const raw=Buffer.from(await options.body.arrayBuffer());
     const boundary=Buffer.from('--'+options.headers['Content-Type'].split('boundary=')[1]);
     const name=JSON.parse(raw.subarray(raw.indexOf('\r\n\r\n')+4,raw.indexOf(boundary,2)-2).toString()).name;
     const data=raw.subarray(raw.indexOf('\r\n\r\n',raw.indexOf(boundary,2))+4,raw.lastIndexOf(boundary)-2);
     if(name==='Checklist.pdf'&&!failed){failed=true;return Response.json({sha256Checksum:'wrong'});}
     assert(!files.has(name));
     const file={name,data,id:String(files.size+1),sha256Checksum:createHash('sha256').update(data).digest('hex')};
     files.set(name,file);
     return Response.json(file);
   }
   if(options.method==='POST')created++;
   folder={...folder,id:'folder',...JSON.parse(options.body)};
   return Response.json(folder);
 };
 const input=new FormData();
 input.set('batch',randomUUID());input.set('notes','Teste');input.set('checks','10001000');
 const jpeg=await require('sharp')({create:{width:32,height:32,channels:3,background:'white'}}).jpeg().toBuffer();
 input.set('0',new Blob([jpeg],{type:'image/jpeg'}),'teste.jpg');
 const vehicle={id:'example',plate:'ABC1D23'};
 await assert.rejects(saveChecklist(drive,vehicle,input),/verification/);
 assert.equal(await readChecklist(drive,vehicle.id),null);
 assert(await saveChecklist(drive,vehicle,input));
 assert(await saveChecklist(drive,vehicle,input));
 assert.equal(created,1);assert.equal(files.size,2);
 const pdf=await PDFDocument.load(await readChecklist(drive,vehicle.id));
 assert.equal(pdf.getPageCount(),2);
 input.set('checks','bad');
 assert.equal(await saveChecklist(drive,vehicle,input),false);
});
