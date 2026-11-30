import { collection, doc, getDocs, limit, onSnapshot, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { getFirebaseDb } from '@/lib/firebase/client';
import { localDay } from '@/lib/basic-flow';
import { receptionConsultants, preparationVehicle } from '@/lib/reception';
import type { Preparation } from '@/lib/preparation-planning';
import type { VehicleFlow } from '@/types/domain';

export function subscribeReceptionVehicles(day:string, data:(rows:VehicleFlow[])=>void, error:(e:Error)=>void) {
  let stopped=false;
  const stop=onSnapshot(query(collection(getFirebaseDb(),'vehiclesFlow'),where('appointmentDate','==',day),limit(301)),snapshot=>{
    if(stopped)return;
    if(snapshot.size>300)return error(new Error('Mais de 300 veículos nesta data. A lista foi bloqueada para evitar dados incompletos.'));
    data(snapshot.docs.map(d=>({...d.data(),id:d.id}) as VehicleFlow));
  },e=>{if(!stopped)error(e);});
  return()=>{stopped=true;stop();};
}
export function subscribeReceptionPlans(day: string, data: (rows: Preparation[]) => void, error: (e: Error) => void) {
  return onSnapshot(query(collection(getFirebaseDb(),'preparationPlans'),where('date','==',day),limit(201)), s => {
    if(s.size>200) return error(new Error('Mais de 200 agendamentos. A lista foi bloqueada para evitar dados incompletos.'));
    data(s.docs.map(d=>({...d.data(),id:d.id}) as Preparation));
  },error);
}
export type ReceptionAction = { kind:'arrive'|'assign'|'start'; consultant:string; location:string } | { kind:'contact'; outcome:string; note:string; nextDate:string };
export async function receptionAction(id:string, action:ReceptionAction, actor:string) {
  const db=getFirebaseDb(), ref=doc(db,'vehiclesFlow',id), audit=doc(collection(db,'flowEvents'));
  await runTransaction(db,async tx=>{
    const snapshot=await tx.get(ref);
    let v:VehicleFlow;
    if(snapshot.exists()) v={...snapshot.data(),id} as VehicleFlow;
    else {
      const prep=await tx.get(doc(db,'preparationPlans',id));
      if(!prep.exists()) throw new Error('Agendamento não encontrado. Atualize a página.');
      v=preparationVehicle({...prep.data(),id} as Preparation);
    }
    if(v.currentLane!=='preparacao_confirmada'||v.status!=='ativo') throw new Error('O veículo já mudou de etapa. Confira a lista atualizada.');
    const patch:Record<string,unknown>={updatedAt:serverTimestamp(),receptionUpdatedBy:actor};
    if(action.kind==='contact') {
      if(v.receptionArrivedAt) throw new Error('O cliente já chegou.');
      if(!['a_caminho','sem_resposta','reagendar'].includes(action.outcome)) throw new Error('Selecione o resultado do contato.');
      if(action.outcome==='reagendar' && (!/^\d{4}-\d{2}-\d{2}$/.test(action.nextDate)||action.nextDate<localDay())) throw new Error('Informe uma data válida para solicitar o reagendamento.');
      Object.assign(patch,{receptionContactAt:serverTimestamp(),receptionContactOutcome:action.outcome,receptionContactNote:action.note.slice(0,1000),receptionNextDate:action.outcome==='reagendar'?action.nextDate:''});
    } else {
      if(v.appointmentDate!==localDay()) throw new Error('Registre chegadas apenas na agenda de hoje.');
      if(!receptionConsultants.includes(action.consultant)||!['sala','consultor'].includes(action.location)) throw new Error('Informe consultor e local de espera.');
      if(v.receptionStartedAt) throw new Error('O atendimento já foi iniciado.');
      if(action.kind==='arrive' && v.receptionArrivedAt) return;
      if(action.kind!=='arrive' && !v.receptionArrivedAt) throw new Error('Registre primeiro a chegada.');
      Object.assign(patch,{consultantName:action.consultant,receptionLocation:action.location});
      if(action.kind==='arrive') patch.receptionArrivedAt=serverTimestamp();
      if(action.kind==='start') patch.receptionStartedAt=serverTimestamp();
    }
    if(snapshot.exists()) tx.update(ref,patch);
    else {
      tx.set(ref,{...v,...patch,createdAt:serverTimestamp()});
      tx.update(doc(db,'preparationPlans',id),{receptionMaterialized:true});
    }
    tx.set(audit,{vehicleFlowId:id,toLane:v.currentLane,actionBy:actor,actionNote:`Recepção: ${action.kind}${action.kind==='contact'?` • ${action.outcome} • ${action.note}`:''}`,createdAt:serverTimestamp()});
  });
}
export async function receptionWalkIn(input:{client:string;phone:string;plate:string;model:string;service:string;consultant:string}, actor:string, vehicles:VehicleFlow[]) {
  const plate=input.plate.replace(/[^a-z0-9]/gi,'').toUpperCase();
  if(!input.client.trim()||!input.service.trim()||!input.model.trim()||!(/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(plate))||!receptionConsultants.includes(input.consultant)) throw new Error('Informe cliente, modelo, placa válida, serviço e consultor.');
  if(vehicles.some(v=>v.status==='ativo'&&v.plate?.replace(/[^a-z0-9]/gi,'').toUpperCase()===plate)) throw new Error('Já existe um veículo ativo com esta placa. Use o registro existente.');
  const conflicts=await getDocs(query(collection(getFirebaseDb(),'vehiclesFlow'),where('plate','==',plate),where('status','==','ativo'),limit(1)));
  if(!conflicts.empty) throw new Error('Já existe um veículo ativo com esta placa. Confira o Fluxo antes de cadastrar outro atendimento.');
  const db=getFirebaseDb(),id=`passante-${localDay()}-${plate}`,ref=doc(db,'vehiclesFlow',id),audit=doc(collection(db,'flowEvents'));
  await runTransaction(db,async tx=>{
    if((await tx.get(ref)).exists()) throw new Error('Este passante já foi cadastrado hoje.');
    tx.set(ref,{appointmentId:id,origin:'passante',status:'ativo',currentLane:'preparacao_confirmada',appointmentDate:localDay(),appointmentTime:new Date().toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}),clientName:input.client.trim(),phone:input.phone.trim(),plate,model:input.model.trim(),serviceLabel:input.service.trim(),consultantName:input.consultant,customerWaits:false,washType:'nao',priority:'normal',receptionArrivedAt:serverTimestamp(),receptionLocation:'sala',receptionUpdatedBy:actor,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    tx.set(audit,{vehicleFlowId:id,toLane:'preparacao_confirmada',actionBy:actor,actionNote:'Passante cadastrado pela recepção',createdAt:serverTimestamp()});
  });
}
