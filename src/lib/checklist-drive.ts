import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts } from "pdf-lib";

const root = "16wc4GeOC2xLx4QVOnYtblqM5KBgVHpN4";
const api = "https://www.googleapis.com/drive/v3/files";
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const labels = ["CRLV","Chave reserva","Manual do proprietário","Estepe / macaco / chave","Tapetes","Multimídia / rádio","Antena / calotas","Objetos de valor"];
const views = ["Frente","Traseira","Lateral esquerda","Lateral direita","Painel e quilometragem","Avarias"];
type RecordData = { id:string; plate?:string; clientName?:string; model?:string; chassi?:string; consultantName?:string };
type Photo = { name:string; bytes:Uint8Array };
type DriveFile = { id:string; name:string; sha256Checksum?:string; appProperties?:Record<string,string> };

export async function driveSession() {
  const client_id=process.env.CHECKLIST_GOOGLE_CLIENT_ID;
  const client_secret=process.env.CHECKLIST_GOOGLE_CLIENT_SECRET;
  const refresh_token=process.env.CHECKLIST_GOOGLE_REFRESH_TOKEN;
  if(!client_id || !client_secret || !refresh_token) return null;
  const response=await fetch("https://oauth2.googleapis.com/token",{
    method:"POST",body:new URLSearchParams({client_id,client_secret,refresh_token,grant_type:"refresh_token"}),
    cache:"no-store",signal:AbortSignal.timeout(12000)
  });
  if(!response.ok) throw Error("Drive authorization failed");
  const token=(await response.json()).access_token;
  if(!token)throw Error("Missing token");
  return async (url:string,options:RequestInit={})=>{
    const response=await fetch(url,{...options,headers:{...options.headers,Authorization:"Bearer "+token},
      cache:"no-store",signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error("Drive operation failed");
    return response;
  };
}
type Session=NonNullable<Awaited<ReturnType<typeof driveSession>>>;
async function find(drive:Session,parent:string,filter:string) {
  if(!/^[\w-]+$/.test(parent))throw Error("Invalid parent");
  const params=new URLSearchParams({q:"'"+parent+"' in parents and trashed=false and "+filter,
    fields:"files(id,name,sha256Checksum,appProperties)",orderBy:"createdTime desc",pageSize:"1"});
  return (await (await drive(api+"?"+params)).json()).files[0] as DriveFile|undefined;
}
const property=(key:string,value:string)=>"appProperties has { key='"+key+"' and value='"+value+"' }";
const chipKey=(id:string)=>digest(Buffer.from(id));

export async function readChecklist(drive:Session,id:string){
  const folder=await find(drive,root,property("chip",chipKey(id))+" and "+property("complete","yes"));
  if(!folder)return null;
  const pdf=await find(drive,folder.id,"name='Checklist.pdf' and mimeType='application/pdf'");
  if(!pdf)throw Error("Missing PDF");
  const data=await (await drive(api+"/"+pdf.id+"?alt=media")).arrayBuffer();
  if(digest(new Uint8Array(data))!==pdf.sha256Checksum)throw Error("Incomplete PDF");
  return data;
}

async function makePdf(vehicle:RecordData,checks:boolean[],notes:string,photos:Photo[],stamp:string){
  const pdf=await PDFDocument.create({updateMetadata:false});
  const font=await pdf.embedFont(StandardFonts.Helvetica);
  let page=pdf.addPage([595,842]),y=795;
  function line(value:string,size=12){
    const clean=value.normalize("NFC").replace(/[^\x20-\x7e\u00a0-\u00ff]/g," ");
    for(const segment of clean.match(/.{1,68}/g)??[""]){
      if(y<50){page=pdf.addPage([595,842]);y=795;}
      page.drawText(segment,{font,size,x:36,y});y-=size+7;
    }
  }
  line("Terra Santa Aracaju | Checklist de recebimento",18);
  line(stamp);
  line("Cliente: "+(vehicle.clientName||"-"));
  line("Placa: "+(vehicle.plate||"-")+"    Modelo: "+(vehicle.model||"-"));
  line("Chassi: "+(vehicle.chassi||"-"));
  line("Consultor: "+(vehicle.consultantName||"-"));
  line("Itens presentes",15);
  labels.forEach((label,i)=>line((checks[i]?"[X] ":"[ ] ")+label));
  line("Observações",15);
  notes.split("\n").forEach(text=>line(text));
  for(const photo of photos){
    const img=await pdf.embedJpg(photo.bytes);
    const {width,height}=img.scaleToFit(520,730);
    page=pdf.addPage([595,842]);y=795;
    line((vehicle.plate||"-")+" | "+photo.name,15);
    page.drawImage(img,{x:(595-width)/2,y:y-height,width,height});
  }
  return pdf.save();
}

export async function saveChecklist(drive:Session,vehicle:RecordData,form:FormData){
  const notes=String(form.get("notes")??"");
  const checks=String(form.get("checks")??"");
  const batch=String(form.get("batch")??"");
  if(!/^[01]{8}$/.test(checks)||notes.length>1000||!/^[a-f0-9-]{36}$/.test(batch))return false;
  const photos:Photo[]=[];
  for(const [key,file] of form){
    if(typeof file==="string")continue;
    const index=Number(key);
    if(!/^\d{1,3}$/.test(key)||photos.length>=20||file.type!=="image/jpeg"||file.size>3500000)return false;
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes[0]!==255||bytes[1]!==216||photos.some(p=>p.name.startsWith(index+" - ")))return false;
    photos.push({name:index+" - "+(views[index]??("Adicional "+(index-5)))+".jpg",bytes});
  }
  const chip=chipKey(vehicle.id);
  const submission=digest(Buffer.from(JSON.stringify([chip,batch,checks,notes,photos.map(p=>[p.name,digest(p.bytes)])])));
  const stamp=new Date().toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});
  const props={chip,submission,stamp};
  let folder=await find(drive,root,property("submission",submission));
  if(folder?.appProperties?.complete==="yes")return true;
  const pdf=await makePdf(vehicle,Array.from(checks,c=>c==="1"),notes,photos,folder?.appProperties?.stamp||stamp);
  if(!folder){
    const plate=(vehicle.plate||"SEM PLACA").replace(/[^\w -]/g,"");
    folder=await (await drive(api,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({name:stamp.slice(0,10).split("/").reverse().join("-")+" - "+plate+" - "+submission.slice(0,8),
        parents:[root],mimeType:"application/vnd.google-apps.folder",appProperties:props})})).json() as DriveFile;
  }
  for(const {name,bytes} of [...photos,{name:"Checklist.pdf",bytes:pdf}]){
    const existing=await find(drive,folder.id,"name='"+name+"'");
    if(existing?.sha256Checksum===digest(bytes))continue;
    const type=name.endsWith(".pdf")?"application/pdf":"image/jpeg";
    const boundary="checklist_"+crypto.randomUUID();
    const metadata=existing?{name}:{name,parents:[folder.id]};
    const body=new Blob(["--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",
      JSON.stringify(metadata),"\r\n--"+boundary+"\r\nContent-Type: "+type+"\r\n\r\n",
      new Uint8Array(bytes),"\r\n--"+boundary+"--\r\n"]);
    const uploaded=await (await drive("https://www.googleapis.com/upload/drive/v3/files"+(existing?"/"+existing.id:"")+"?uploadType=multipart&fields=id,sha256Checksum",
      {method:existing?"PATCH":"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body})).json();
    if(uploaded.sha256Checksum!==digest(bytes))throw Error("Upload verification failed");
  }
  const result=await (await drive(api+"/"+folder.id+"?fields=appProperties",{method:"PATCH",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({appProperties:{...props,stamp:folder.appProperties?.stamp||stamp,complete:"yes"}})})).json();
  return result.appProperties?.complete==="yes";
}
