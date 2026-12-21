import { getFirebaseAdminAuth, getFirebaseAdminDb } from "@/lib/firebase/admin";
import { canAccessPath } from "@/lib/access-control";
import { driveSession, readChecklist, saveChecklist } from "@/lib/checklist-drive";
import type { UserProfile } from "@/types/domain";

export const runtime="nodejs";
export const maxDuration=60;
const fail=(status:number,error:string)=>Response.json({error},{status});
async function handle(request:Request){
  const id=new URL(request.url).searchParams.get("chip");
  const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if(!id||id.includes("/")||id.length>256)return fail(400,"Chip inválido.");
  if(!token)return fail(401,"Faça login novamente.");
  if(Number(request.headers.get("content-length"))>4000000)return fail(413,"Fotos acima do limite de envio.");
  try{
    const auth=await getFirebaseAdminAuth().verifyIdToken(token).catch(()=>null);
    if(!auth)return fail(401,"Sessão inválida.");
    const db=getFirebaseAdminDb();
    const [profile,chip]=await db.getAll(db.collection("users").doc(auth.uid),db.collection("vehiclesFlow").doc(id));
    const user=profile.data() as UserProfile|undefined;
    if(!user?.active||!canAccessPath(user.role,"/fluxo",user.allowedPaths))return fail(403,"Acesso ao Fluxo necessário.");
    const vehicle=chip.data();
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
