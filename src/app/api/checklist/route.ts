import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { checklistRecords } from "@/lib/checklist-records";
import { canAccessPath } from "@/lib/access-control";
import { driveSession, readChecklist, saveChecklist } from "@/lib/checklist-drive";

export const runtime="nodejs";
export const maxDuration=60;
const fail=(status:number,error:string)=>Response.json({error},{status});
async function handle(request:Request){
  if(process.env.NEXT_PUBLIC_FLOW_CONTINGENCY!=="true")return fail(404,"Contingência desativada.");
  const id=new URL(request.url).searchParams.get("chip");
  const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if(!id||id.includes("/")||id==="."||id===".."||id.length>256)return fail(400,"Chip inválido.");
  if(!token)return fail(401,"Faça login novamente.");
  if(Number(request.headers.get("content-length"))>4000000)return fail(413,"Fotos acima do limite de envio.");
  try{
    const projectId=process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if(!projectId)return fail(503,"Projeto não configurado.");
    const app=getApps().find(item=>item.name==="checklist")??initializeApp({projectId},"checklist");
    const auth=await getAuth(app).verifyIdToken(token).catch(()=>null);
    if(!auth)return fail(401,"Sessão inválida.");
    const {user,vehicle}=await checklistRecords(projectId,token,auth.uid,id);
    if(!user?.active||!canAccessPath(user.role,"/fluxo",user.allowedPaths))return fail(403,"Acesso ao Fluxo necessário.");
    if(!vehicle)return fail(404,"Chip não encontrado.");
    if(request.method==="POST"&&vehicle.status!=="ativo")return fail(409,"Chip encerrado. Salve uma cópia em PDF.");
    const drive=await driveSession();
    if(!drive)return fail(503,"Drive não configurado. Salve uma cópia local em PDF.");
    if(request.method==="GET"){
      const pdf=await readChecklist(drive,id);
      return pdf?new Response(pdf,{headers:{"Content-Type":"application/pdf","Cache-Control":"private, no-store","Content-Disposition":"inline; filename=Checklist.pdf"}})
        :fail(404,"Nenhum checklist finalizado para este chip.");
    }
    const ok=await saveChecklist(drive,{...vehicle,id},await request.formData());
    return ok?Response.json({saved:true}):fail(400,"Confira as fotos e os campos do checklist.");
  }catch{
    return fail(503,"Não foi possível confirmar a operação no Drive. Tente novamente.");
  }
}
export const GET=handle;
export const POST=handle;
