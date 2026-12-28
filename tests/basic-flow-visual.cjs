// Synthetic data only. No Firebase initialization or production writes.
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function load(file,mocks={}) {
 const mod={exports:{}};
 new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText)(n=>mocks[n]??require(n),mod,mod.exports);
 return mod.exports;
}
const domain=load('src/lib/basic-flow.ts');
const vehicles=domain.basicLanes.map((lane,index)=>({id:'test-'+index,status:lane.id==='entregue'?'entregue':'ativo',currentLane:lane.id,clientName:'CLIENTE DE TESTE '+(index+1),plate:'ABC1D23',model:'HB20',serviceLabel:'Revisão 01',consultantName:'Eliane',technicianName:'Wesley',appointmentDate:'2026-09-25',appointmentTime:'09:00',washType:'simples'}));
const form={vehicleId:'test-0',from:'preparacao_confirmada',to:'aguardando_servico',actor:'Teste',actorId:'test',consultant:'Eliane',technician:'Wesley',washType:'simples',promised:'',note:'',customerWaits:false,onTime:true,pending:false,nps:''};
vehicles.forEach(vehicle=>{vehicle.promisedDeliveryAt='2026-09-25T17:00:00-03:00';});
Object.assign(vehicles[1],{customerWaits:true,attendanceStartedAt:'2026-09-25T10:30:00Z',appointmentTime:'10:00'});
vehicles[1].phone='(79) 99999-1234';
vehicles[2].serviceLabel='Reparo geral';
vehicles[3].serviceLabel='Diagnóstico';
vehicles[5].serviceLabel='Embelezamento';
vehicles[6].readyForDeliveryAt='2026-09-25T11:00:00-03:00';
vehicles[7].deliveredAt='2026-09-25T12:00:00-03:00';
vehicles.push({...vehicles[6],id:'ready-old',clientName:'CLIENTE DE TESTE ANTERIOR',plate:'DEF2G34',readyForDeliveryAt:'2026-09-24T16:00:00-03:00'});
const output=path.resolve('output/basic-flow-qa');fs.mkdirSync(output,{recursive:true});
function headerCss(css) {
 const globals=[];
 return css.replace(/:global\(([^)]+)\)/g,(_,s)=>`__GLOBAL_${globals.push(s)-1}__`)
  .replace(/\.([a-zA-Z][\w-]*)/g,'.header_$1').replace(/__GLOBAL_(\d+)__/g,(_,i)=>globals[Number(i)]);
}
const auth={useAuth:()=>({profile:{role:'admin',name:'Usuário de teste'},user:{uid:'test'},logout(){}})};
const access=load('src/lib/access-control.ts',{'@/lib/limited-operation':load('src/lib/limited-operation.ts')});
const manualMocks={
 '@/context/auth-context':auth,'@/lib/access-control':access,
 './manual-os-button.module.css':{default:new Proxy({},{get:(_,key)=>'header_'+key})}
};
process.env.NEXT_PUBLIC_FLOW_CONTINGENCY='false';
process.env.NEXT_PUBLIC_CHECKLIST_DRIVE_ENABLED='true';
const disabled=load('src/components/manual-os-button.tsx',manualMocks);
if(renderToStaticMarkup(React.createElement(disabled.ManualOsButton,{vehicle:vehicles[1],noShow:false})))throw Error('Contingency actions visible while disabled');
process.env.NEXT_PUBLIC_FLOW_CONTINGENCY='true';
process.env.NEXT_PUBLIC_CHECKLIST_DRIVE_ENABLED='false';
const manual=load('src/components/manual-os-button.tsx',manualMocks);
vehicles[1].chassi='9TESTE00000000001';
const originalAuth=auth.useAuth;
for(const [role,allowedPaths,allowed] of [['tecnico',undefined,true],['lider_lavagem',undefined,true],['consultor',[],false],['recepcao',['/fluxo'],true],['qualidade',undefined,false]]){
 auth.useAuth=()=>({profile:{role,allowedPaths}});
 const markup=renderToStaticMarkup(React.createElement(manual.ManualOsButton,{vehicle:vehicles[1],noShow:false}));
 if(markup.includes('O.S. manual')!==allowed)throw Error('OS access: '+role);
}
auth.useAuth=originalAuth;
const {AppHeader}=load('src/components/app-header.tsx',{
 'next/navigation':{usePathname:()=>'/fluxo'},'next/link':{default:({children,href})=>React.createElement('a',{href},children)},
 '@/context/auth-context':auth,'@/lib/access-control':{canAccessPath:()=>false,roleLabel:()=> 'Administrador'},
 './app-header.module.css':{default:new Proxy({},{get:(_,key)=>'header_'+key})},
});
for(const modal of [false,true]){
 let state=0;const values=['2026-09-25',vehicles,'',true,true,'','',modal?vehicles[0]:null,modal?form:null,false,'','','todos',new Date('2026-09-25T13:00:00-03:00'),new Date('2026-09-25T13:00:00-03:00')];
 const {BasicFlowBoard}=load('src/components/basic-flow-board.tsx',{
  'next/dynamic':{default:()=>()=>null},
  react:{...React,useState:()=>[values[state++],()=>{}]},
  'next/link':{default:({children,href})=>React.createElement('a',{href},children)},
  '@/context/auth-context':auth,'@/components/app-header':{AppHeader},
  '@/lib/access-control':{allowedPathsForRole:()=>['/preparacao','/fluxo','/pos-servico']},
  '@/lib/basic-flow':domain,'@/services/basic-flow':{},
  '@/components/manual-os-button':manual,
  '@/services/basic-walk-in':{canAddBasicWalkIn:()=>true},
  './basic-flow-board.module.css':{default:new Proxy({},{get:(_,key)=>key})}
 });
 const css=fs.readFileSync('src/app/globals.css','utf8').replace('@import "tailwindcss";','')
   +headerCss(fs.readFileSync('src/components/app-header.module.css','utf8'))
   +headerCss(fs.readFileSync('src/components/manual-os-button.module.css','utf8'))
   +fs.readFileSync('src/components/basic-flow-board.module.css','utf8').replace(/:global\(([^)]+)\)/g,'$1');
 fs.writeFileSync(path.join(output,modal?'modal.html':'board.html'),'<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;font-family:Arial}button,input,select,textarea{font:inherit}button{cursor:pointer;padding:10px;border-radius:6px}.primary-btn{background:#002c5f;color:white;border:1px solid #002c5f}.ghost-btn{background:white;border:1px solid #ccd7dd}'+css+'</style>'+renderToStaticMarkup(React.createElement(BasicFlowBoard))+'</html>');
}
const deliveryGroups=domain.deliveryIndicators(vehicles,'2026-09-25');
const previewHtml=fs.readFileSync(path.join(output,'board.html'),'utf8');
const previewControls='<aside style="padding:10px 16px;background:#002c5f;color:white;font:14px Arial">Prévia com dados fictícios · produção não alterada <button id="preview-reset" style="margin-left:16px">Mostrar todos</button></aside>';
let formHtml=fs.readFileSync('public/OS_Contingencia_Aracaju.html','utf8');
const sourceFile=process.env.OS_CATALOG_HTML;
const partsFile=process.env.OS_PARTS_XLSX;
const offlineForm=path.join(output,'OS_Contingencia_Catalogo.html');
let checkPart;
if(sourceFile){
 const raw=fs.readFileSync(sourceFile,'utf8').match(/<script\b[^>]*\bid=["']catalog-data["'][^>]*>([\s\S]*?)<\/script>/i);
 const data=JSON.parse(raw[1]);
 const catalog={};
 for(const type of ['services','parts'])catalog[type]=data[type].map(({code,desc})=>({code,desc}));
 if(partsFile){
  const {parseHyundaiPartsCatalog}=load('src/lib/hyundai-parts-catalog.ts');
  const items=parseHyundaiPartsCatalog(fs.readFileSync(partsFile));
  const byCode=new Map(catalog.parts.map(item=>[item.code.trim().toUpperCase(),item]));
  checkPart=items.find(item=>item.reference==='3287625000')??items.at(-1);
  for(const {reference:code,description:desc} of items)byCode.set(code,{code,desc});
  catalog.parts=[...byCode.values()];
  console.log({references:items.length,parts:catalog.parts.length,services:catalog.services.length,checkPart:checkPart.reference});
 }
 formHtml=formHtml.replace('{"services":[],"parts":[]}',()=>JSON.stringify(catalog).replaceAll('<','\\u003c'));
}
if(partsFile&&sourceFile)fs.writeFileSync(offlineForm,formHtml);
const previewScript=`<script>
 const names=${JSON.stringify([deliveryGroups.previous,deliveryGroups.today,deliveryGroups.delivered].map(items=>items.map(v=>v.clientName)))};
 const chips=[...document.querySelectorAll('.flow-chip')];
 const metrics=[...document.querySelectorAll('.flow-status-strip button')];
 function show(group){
   chips.forEach(chip=>{chip.style.display=group!==null&&!names[group].includes(chip.querySelector('.client').textContent)?'none':'';});
   metrics.forEach((button,index)=>button.classList.toggle('selected',group!==null&&index===group+3));
 }
 document.querySelectorAll('button').forEach(button=>{button.disabled=true;});
 const osHtml=${JSON.stringify(formHtml).replaceAll('<','\\u003c')};
 const examples=${JSON.stringify(vehicles)};
 for(const chip of chips){
   const open=chip.querySelector('[data-form=os]');
   if(!open)continue;
   const v=examples.find(item=>item.clientName===chip.querySelector('.client').textContent);
   const dialog=chip.querySelector('dialog'), close=dialog.querySelector('button');
   open.disabled=close.disabled=false;
   close.onclick=()=>{if(confirm('Fechar? Imprima ou salve o PDF antes de fechar, para não perder os dados preenchidos.'))dialog.close()};
   dialog.oncancel=e=>{e.preventDefault();close.click()};
   dialog.onclose=()=>{if(!dialog.open)dialog.querySelector('iframe')?.remove()};
   const checklistButton=chip.querySelector('[data-form=checklist]');
   checklistButton.disabled=false;
   checklistButton.onclick=open.onclick=event=>{
     const checklist=event.currentTarget===checklistButton;
     close.textContent=checklist?'Fechar checklist':'Fechar O.S.';
     dialog.querySelector('iframe')?.remove();
     const frame=document.createElement('iframe');
     frame.className='header_frame';
     frame.onload=()=>{
       frame.contentWindow.postMessage({type:checklist?'fluxo-checklist':'fluxo-os-contingencia',fields:{client:v.clientName,vehicle:v.model,plate:v.plate,vin:v.chassi,phone:v.phone,consultor:v.consultantName}},'*');
       if(checklist){
         const channel=new MessageChannel();
         channel.port1.onmessage=({data})=>channel.port1.postMessage({preview:true,count:data.photos.length});
         frame.contentWindow.postMessage({type:'checklist-channel',preview:true},'*',[channel.port2]);
       }
     };
     frame.srcdoc=checklist?${JSON.stringify(fs.readFileSync('public/Checklist_Recebimento.html','utf8')).replaceAll('<','\\u003c')}:osHtml;
     dialog.append(frame);
     dialog.showModal();
   };
 }
 metrics.slice(3).forEach((button,index)=>{button.disabled=false;button.onclick=()=>show(index);});
 document.querySelectorAll('input,select').forEach(control=>{control.disabled=true;});
 document.querySelectorAll('a').forEach(link=>{link.removeAttribute('href');});
 const reset=document.querySelector('#preview-reset');reset.disabled=false;reset.onclick=()=>show(null);
 const demo=document.createElement('button');
 demo.textContent='Abrir O.S. de exemplo';
 demo.onclick=()=>document.querySelector('.lane-aguardando_servico [data-form=os]').click();
 reset.after(demo);
 document.querySelector('.flow-total').disabled=false;document.querySelector('.flow-total').onclick=()=>show(null);
 </script>`;
fs.writeFileSync(path.join(output,'preview.html'),previewHtml.replace('<div class="app-shell"',previewControls+'<div class="app-shell"').replace('</html>',previewScript+'</html>'));
async function main(){
 const {chromium}=require(path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{for(const [name,width,height] of [['desktop',1920,1080],['laptop',1440,900],['mobile',390,844]]){
  const page=await browser.newPage({viewport:{width,height}});
  for(const kind of ['board','modal']){
   await page.goto('file:///'+path.join(output,kind+'.html').replaceAll('\\','/'));
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Page overflow: '+name+' '+kind);
   if(await page.locator('.flow-lane').count()!==8)throw Error('Expected the original eight lanes');
   if(await page.locator('a.client-link[href="https://wa.me/5579999991234"][target="_blank"]').count()!==1)throw Error('Missing client WhatsApp link');
   if(await page.getByRole('button',{name:'Abrir menu de páginas'}).count()!==1)throw Error('Missing original menu');
   if(await page.getByRole('button',{name:'+ Passante',exact:true}).count()!==1)throw Error('Missing restored walk-in button');
   if(await page.locator('.flow-metrics').count()!==1)throw Error('Missing original metrics');
   const total=Number(await page.locator('.flow-total strong').textContent());
   for(const group of await page.locator('.flow-metric-group').all()) {
    const sum=await group.locator('.metric-line-btn b').evaluateAll(nodes=>nodes.reduce((sum,n)=>sum+Number(n.textContent),0));
    if(sum!==total)throw Error('Breakdown does not equal active total');
   }
   if(await page.locator('.flow-status-strip .flow-metric').count()!==6)throw Error('Expected six status indicators');
   for(const label of ['Prontos — dias anteriores','Prontos — hoje','Entregues aos clientes']) {
    const metric=page.locator('.flow-status-strip button').filter({hasText:label});
    if(await metric.locator('strong').textContent()!=='1')throw Error('Incorrect delivery metric: '+label);
   }
   if(await page.locator('.flow-status-strip button').evaluateAll(nodes=>nodes.some(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1)))throw Error('Delivery metric overflow');
   if(await page.getByText('Atualização em tempo real ativa',{exact:true}).count())throw Error('Active status text still visible');
   for(const [service,color] of [['revisao','rgb(39, 128, 76)'],['reparo','rgb(231, 124, 25)'],['diagnostico','rgb(211, 50, 50)'],['embelezamento','rgb(134, 66, 179)']]) {
    if(await page.locator('.flow-chip.'+service).first().evaluate(n=>getComputedStyle(n).borderLeftColor)!==color)throw Error('Incorrect service color: '+service);
   }
   if(await page.locator('.mercosulPlate').evaluateAll(nodes=>nodes.some(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1||n.getBoundingClientRect().height!==68)))throw Error('Plate overflow');
   if(await page.locator('.plateNumber').first().innerText()!=='ABC\n1D23')throw Error('Expected two-line plate');
   if(await page.locator('.flow-chip').evaluateAll(nodes=>nodes.some(n=>n.parentElement.clientWidth-n.getBoundingClientRect().width>9)))throw Error('Chip does not fill its column');
   if(await page.locator('.chipTimes').filter({hasText:'Recebido:'}).count()<1)throw Error('Missing received time');
   if(await page.getByTitle('Cliente aguardando na loja').count()<1)throw Error('Missing waiting indicator');
   if(await page.locator('.chipTimes').evaluateAll(nodes=>nodes.some(node=>node.scrollWidth>node.clientWidth+1)))throw Error('Chip time overflow');
   if(await page.locator('.time-bar-top').count()!==vehicles.length)throw Error('Missing delivery forecasts');
   if(await page.locator('.time-bar-top').evaluateAll(nodes=>nodes.some(n=>n.scrollWidth>n.clientWidth+1)))throw Error('Delivery forecast overflow');
   if(await page.locator('.flow-chip:has(.time-bar):has(.chip-move-btn)').evaluateAll(nodes=>nodes.some(n=>{
    const button=n.querySelector('.chip-move-btn').getBoundingClientRect(),bar=n.querySelector('.time-bar').getBoundingClientRect();
    const track=n.querySelector('.time-track').getBoundingClientRect();
    return button.top>=bar.bottom||button.bottom<=bar.top||track.right>button.left;
   })))throw Error('Move button must align with forecast without overlap');
   await page.screenshot({path:path.join(output,name+'-'+kind+'.png'),fullPage:true});
  }await page.close();
 }
 const preview=await browser.newPage();
 preview.on('pageerror',error=>console.error(error.message));
 await preview.goto('file:///'+path.join(output,'preview.html').replaceAll('\\','/'));
 if(await preview.locator('.lane-no-show-body .header_shortcut,.lane-entregue [data-form]').count())throw Error('OS on inactive chip');
 for(const width of [1440,390]){
  await preview.setViewportSize({width,height:850});
  await preview.locator('.lane-aguardando_servico [data-form=os]').click({timeout:3000});
  const frame=preview.frameLocator('dialog[open] iframe');
  await frame.locator('#f-client').waitFor({timeout:4000});
  for(const [key,value] of Object.entries({client:vehicles[1].clientName,plate:vehicles[1].plate,vehicle:vehicles[1].model,vin:vehicles[1].chassi,phone:vehicles[1].phone,consultor:vehicles[1].consultantName})){
   if(await frame.locator('#f-'+key).inputValue()!==value)throw Error('OS field '+key);
  }
  await frame.locator('#os').fill('TESTE-01');
  if(await frame.locator('#photo-grid').count())throw Error('Checklist still in OS');
  if(sourceFile){
   if(width===390){
    await frame.locator('#catalog-file').setInputFiles(partsFile?offlineForm:sourceFile);
    await frame.locator('#catalog-status').filter({hasText:'Catálogo atualizado'}).waitFor({state:'attached',timeout:5000});
   }
   const checks=[['services','alinhamento','AB-HMB'],['parts','99N88MB00ROSA','99N88MB00ROSA']];
   if(checkPart)checks.push(['parts',checkPart.reference,checkPart.reference],['parts','SUPORTE DE TETO PARA BIKE','ACN21MB000']);
   for(const [type,query,expected] of checks){
    const inputs=frame.locator('#'+type+' tr').first().locator('input');
    const input=inputs.nth(type==='services'||query.includes(' ')?1:0);
    await input.scrollIntoViewIfNeeded();
    await input.fill(query);
    await frame.locator('.catalog-option').filter({hasText:expected}).first().click({timeout:3000});
    if(await inputs.first().inputValue()!==expected||!(await inputs.nth(1).inputValue()))throw Error('Missing suggestion '+type);
   }
  }
  if(await frame.locator('.field .copy:visible').count())throw Error('Duplicate print fields');
  await frame.locator('body').evaluate(node=>node.ownerDocument.defaultView.dispatchEvent(new Event('beforeprint')));
  await preview.emulateMedia({media:'print'});
  if(!(await frame.locator('body').innerText()).includes(vehicles[1].clientName))throw Error('Missing print name');
  await preview.emulateMedia({media:'screen'});
  await preview.screenshot({path:path.join(output,'os-'+width+'.png')});
  preview.once('dialog',d=>d.accept());
  await preview.locator('dialog[open] button').click();
  await preview.locator('.lane-aguardando_servico [data-form=checklist]').click({timeout:3000});
  await frame.locator('#identity').getByText(vehicles[1].clientName).waitFor({timeout:5000});
  await frame.getByLabel('CRLV').check();
  await frame.locator('#notes').fill('Teste de recebimento');
  if(await frame.locator('body').evaluate(b=>b.scrollWidth>b.clientWidth))throw Error('Checklist overflow');
  await preview.screenshot({path:path.join(output,'checklist-'+width+'.png')});
  const photo=frame.locator('#photo-grid article').first();
  const picker=preview.waitForEvent('filechooser',{timeout:5000});
  await photo.getByText('Tirar foto').click();
  await (await picker).setFiles({name:'teste.png',mimeType:'image/png',buffer:await preview.screenshot()});
  await photo.locator('img').waitFor({state:'visible',timeout:5000});
  await frame.locator('#finish').click({timeout:5000});
  await frame.locator('#photo-status').filter({hasText:'1 foto(s)'}).waitFor({timeout:5000});
  await frame.locator('body').evaluate(node=>node.ownerDocument.defaultView.dispatchEvent(new Event('beforeprint')));
  await preview.emulateMedia({media:'print'});
  if(!await frame.locator('#photo-print figure img').isVisible()||!await frame.getByText('Teste de recebimento').first().isVisible()&& !await frame.locator('#notes-print').isVisible())throw Error('Missing photo annex or notes');
  await preview.emulateMedia({media:'screen'});
  await photo.getByText('Remover').click();
  if(await photo.locator('img[src]').count())throw Error('Photo not removed');
  preview.once('dialog',d=>d.accept());
  await preview.locator('dialog[open] button').click();
 }
 await preview.getByRole('button',{name:'1 Prontos — hoje',exact:true}).click();
 if(await preview.locator('.flow-chip:visible').count()!==1)throw Error('Preview today filter failed');
 await preview.getByRole('button',{name:'Mostrar todos',exact:true}).click();
 if(await preview.locator('.flow-chip:visible').count()!==vehicles.length)throw Error('Preview reset failed');
 await preview.close();
 console.log('Desktop/mobile screenshots and isolated preview filters passed. Synthetic UI; not an authenticated end-to-end test.');}finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exit(1)});
