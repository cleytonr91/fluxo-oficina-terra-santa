import { and, collection, doc, limit, onSnapshot, or, query, runTransaction, serverTimestamp, Timestamp, where } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { basicTargets, localDay } from "@/lib/basic-flow";
import type { FlowLane, VehicleFlow, WashType } from "@/types/domain";

type ActiveConsumer = {data:(rows:VehicleFlow[])=>void; error:(error:Error)=>void};
class ActiveFlowOverflowError extends Error {}
type ActiveSource = {fresh:boolean;consumers:Set<ActiveConsumer>; rows:VehicleFlow[]|null; error:Error|null; stop:()=>void; close?:ReturnType<typeof setTimeout>};
const activeSources = new Map<string,ActiveSource>();
const activeKey = (day:string, session:string) => `${session}:${day}`;
// The board and preparation share one bounded active query in the same session.
export function subscribeActiveFlow(day:string, session:string, data:ActiveConsumer['data'], error:ActiveConsumer['error']) {
  const key = activeKey(day,session);
  let source = activeSources.get(key);
  const consumer = {data,error};
  if (!source) {
    source = {fresh:false,consumers:new Set(),rows:null,error:null,stop:()=>{}};
    activeSources.set(key,source);
    const current = source;
    const ref = collection(getFirebaseDb(), "vehiclesFlow");
    current.stop = onSnapshot(query(ref, and(where("status", "==", "ativo"), or(
      and(where("currentLane", "==", "preparacao_confirmada"), where("appointmentDate", "==", day)),
      where("currentLane", "in", ["aguardando_servico", "em_servico", "orcamento_complementar", "aguardando_lavagem", "lavagem", "preparacao_entrega"]),
    )), limit(301)), {includeMetadataChanges:true}, snapshot => {
      current.fresh=!snapshot.metadata?.fromCache && !snapshot.metadata?.hasPendingWrites;
      current.error = snapshot.size > 300 ? new ActiveFlowOverflowError("Mais de 300 veículos entre agendamentos de hoje e atendimentos em aberto. Revise os atendimentos pendentes; a lista foi bloqueada para não ficar incompleta.") : null;
      current.rows = current.error ? null : snapshot.docs.map(d=>({...d.data(),id:d.id}) as VehicleFlow);
      for (const listener of current.consumers) { if(current.error) listener.error(current.error); else listener.data(current.rows!); }
    }, failure => { current.error=failure; current.rows=null; for(const listener of current.consumers) listener.error(failure); });
  }
  clearTimeout(source.close);
  source.consumers.add(consumer);
  if(source.error) error(source.error); else if(source.rows) data(source.rows);
  const current = source;
  return () => {
    current.consumers.delete(consumer);
    // Permit a route handoff in the same render cycle without reconnecting.
    if(!current.consumers.size) current.close=setTimeout(()=>{
      if(!current.consumers.size) { current.stop(); activeSources.delete(key); }
    },0);
  };
}
export function activeFlowForPreparation(session:string):VehicleFlow[] {
  const source=activeSources.get(activeKey(localDay(),session));
  if(typeof navigator!=='undefined' && navigator.onLine===false) throw new Error("Conecte-se à internet para conferir o fluxo antes de salvar.");
  if(!source?.consumers.size || !source.rows || !source.fresh || source.error) throw new Error("Aguarde o carregamento dos chips ativos do Fluxo antes de salvar.");
  return source.rows;
}

// Two bounded, non-overlapping subscriptions; no auxiliary collections or writes on load.
export function subscribeBasicFlow(day: string, onData: (vehicles: VehicleFlow[]) => void, onError: (error: Error) => void, today = localDay()) {
  return createBasicFlowSubscription(day, onData, onError, today).stop;
}

export function createBasicFlowSubscription(day: string, onData: (vehicles: VehicleFlow[]) => void, onError: (error: Error) => void, today = localDay(), session = "") {
  const ref = collection(getFirebaseDb(), "vehiclesFlow");
  let active: VehicleFlow[] = [], delivered: VehicleFlow[] = [];
  let activeReady = false, deliveredReady = false, blocked = false;
  let deliveredOverflow = false;
  const emit = () => { if (activeReady && deliveredReady && !blocked && !deliveredOverflow) onData([...active, ...delivered]); };
  let stopped = false, selectedDay = "", generation = 0;
  let stopDelivered: (() => void) | undefined;
  const fail = (error: Error) => { if (!stopped) { blocked = true; onError(error); } };
  const stopActive = subscribeActiveFlow(today,session, rows => {
    if (stopped) return;
    active = rows;
    activeReady = true;
    emit();
  }, error=>{activeReady=false; if(error instanceof ActiveFlowOverflowError) onError(error); else fail(error);});
  function setDay(nextDay: string) {
    if (stopped || blocked || nextDay === selectedDay) return;
    selectedDay = nextDay;
    const request = ++generation;
    stopDelivered?.();
    delivered = []; deliveredReady = false; deliveredOverflow = false;
    const start = new Date(`${nextDay}T00:00:00-03:00`);
    const end = new Date(start.getTime() + 86400000);
    stopDelivered = onSnapshot(query(ref, where("deliveredAt", ">=", Timestamp.fromDate(start)), where("deliveredAt", "<", Timestamp.fromDate(end)), limit(101)), (snapshot) => {
      if (stopped || request !== generation) return;
      deliveredOverflow = snapshot.size > 100;
      if (deliveredOverflow) return onError(new Error("Mais de 100 entregas no dia. Solicite revisão antes de continuar."));
      delivered = snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as VehicleFlow).filter(v => v.status === "entregue");
      deliveredReady = true;
      emit();
    }, error => { if (!stopped && request === generation) fail(error); });
  }
  setDay(day);
  return { setDay, stop: () => { stopped = true; generation++; stopActive(); stopDelivered?.(); } };
}

export type BasicMoveInput = {
  vehicleId: string; from: FlowLane; to: FlowLane; actor: string; actorId: string;
  consultant: string; technician: string; washType: WashType; promised: string;
  roadTestDone?: boolean; note: string; customerWaits: boolean; onTime: boolean; pending: boolean; nps: string;
};
export async function moveBasicVehicle(input: BasicMoveInput) {
  const db = getFirebaseDb();
  const ref = doc(db, "vehiclesFlow", input.vehicleId);
  const event = doc(collection(db, "flowEvents"));
  await runTransaction(db, async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists()) throw new Error("Chip não encontrado.");
    const current = { ...snapshot.data(), id: snapshot.id } as VehicleFlow;
    if (current.status !== "ativo" || current.currentLane !== input.from) throw new Error("Este chip foi alterado por outra pessoa. Feche e confira a etapa atual.");
    if (!basicTargets(current).includes(input.to)) throw new Error("Transição não permitida.");
    const patch: Record<string, unknown> = { currentLane: input.to, updatedAt: serverTimestamp(), basicFlowVersion: 1, basicUpdatedBy: input.actorId };
    if (input.to === "preparacao_entrega") patch.readyForDeliveryAt = serverTimestamp();
    if (input.from === "preparacao_confirmada") {
      if (!input.consultant.trim() || !input.promised || !Number.isFinite(new Date(input.promised).getTime())) throw new Error("Informe consultor e previsão de entrega.");
      if (current.roadTestRequired) {
        if (typeof input.roadTestDone !== "boolean") throw new Error("Informe se o teste de rodagem foi realizado.");
        patch.roadTestDone = input.roadTestDone;
      }
      Object.assign(patch, { consultantName: input.consultant, washType: input.washType, customerWaits: input.customerWaits,
        attendanceStartedAt: serverTimestamp(), attendanceStartedBy: input.actor, receiveNote: input.note,
        promisedDeliveryAt: Timestamp.fromDate(new Date(input.promised)), noShow: false });
    }
    if (input.to === "em_servico") {
      if (!input.technician.trim()) throw new Error("Selecione o técnico responsável.");
      patch.technicianName = input.technician;
    }
    if (input.to === "orcamento_complementar" && input.from !== "lavagem") patch.budgetStatus = "aguardando";
    if (input.from === "orcamento_complementar") {
      if (!input.note.trim()) throw new Error("Registre a decisão do orçamento na observação.");
      Object.assign(patch, { budgetAuthorized: input.to === "aguardando_servico", budgetStatus: "realizado" });
      if (input.to === "aguardando_servico") {
        if (!input.promised || !Number.isFinite(new Date(input.promised).getTime())) throw new Error("Informe a nova previsão de entrega.");
        patch.promisedDeliveryAt = Timestamp.fromDate(new Date(input.promised));
      }
    }
    if (input.from === "em_servico" && input.to !== "orcamento_complementar") patch.serviceCompleted = true;
    if (input.from === "lavagem") Object.assign(patch, { washDone: true, washingAdvanced: false, advancedWashReturnLane: null });
    if (input.to === "entregue") {
      if (!current.technicianName) throw new Error("O chip precisa de técnico responsável antes da entrega.");
      Object.assign(patch, { status: "entregue", deliveredAt: serverTimestamp(), deliveredOnTime: input.onTime, hasPendingIssue: input.pending, futureNote: input.note });
      if (input.nps !== "") {
        const score = Number(input.nps);
        if (!Number.isInteger(score) || score < 0 || score > 10) throw new Error("Nota deve estar entre 0 e 10.");
        patch.internalNps = score;
      }
      tx.set(doc(db, "deliveries", input.vehicleId), { vehicleFlowId: input.vehicleId, technicianName: current.technicianName, deliveredAt: serverTimestamp(), deliveredOnTime: input.onTime, hasPendingIssue: input.pending, futureNote: input.note, createdBy: input.actor, createdAt: serverTimestamp(), basicFlowVersion: 1 }, { merge: true });
    }
    tx.update(ref, patch);
    tx.set(event, { vehicleFlowId: input.vehicleId, fromLane: input.from, toLane: input.to, actionBy: input.actor, actionNote: input.note || "Movimentação no fluxo básico", createdAt: serverTimestamp(), basicFlowVersion: 1, actorId: input.actorId });
  });
}
