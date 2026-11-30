import { basicConsultants } from '@/lib/basic-flow';

export const receptionConsultants = basicConsultants.filter(name => name !== 'Cleverton');

import type { VehicleFlow } from '@/types/domain';
import type { Preparation } from '@/lib/preparation-planning';

export function timeValue(value: unknown): number {
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') return value.toDate().getTime();
  if (value instanceof Date) return value.getTime();
  return typeof value === 'string' ? new Date(value).getTime() : NaN;
}
export function scheduledTime(v: VehicleFlow) { return timeValue(`${v.appointmentDate}T${v.appointmentTime}:00-03:00`); }
export function receptionOrder(a: VehicleFlow, b: VehicleFlow) {
  const first = a.origin === 'passante' ? timeValue(a.receptionArrivedAt) : scheduledTime(a);
  const second = b.origin === 'passante' ? timeValue(b.receptionArrivedAt) : scheduledTime(b);
  return ((Number.isFinite(first) ? first : Infinity) - (Number.isFinite(second) ? second : Infinity)) || a.id.localeCompare(b.id);
}
export function waitInfo(v: VehicleFlow, now: number) {
  const arrival = timeValue(v.receptionArrivedAt), end = timeValue(v.receptionStartedAt);
  const seconds = Number.isFinite(arrival) ? Math.max(0, Math.floor(((Number.isFinite(end) ? end : now) - arrival) / 1000)) : 0;
  const scheduled = scheduledTime(v);
  const late = Math.max(0, now - Math.max(arrival, v.origin === 'agendado' && Number.isFinite(scheduled) ? scheduled : arrival));
  return { label: `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`, early: arrival < scheduled, tone: Number.isFinite(end) ? 'done' : late >= 1200000 ? 'late' : late >= 600000 ? 'warn' : 'normal' };
}
export function preparationVehicle(p: Preparation): VehicleFlow {
  const a = p.appointment;
  return { id:p.id, appointmentId:p.id, origin:'agendado', status:'ativo', currentLane:'preparacao_confirmada', appointmentDate:p.date, appointmentTime:a.time, clientName:a.client, phone:a.phone, plate:p.parts.plate ?? a.plate, chassi:p.parts.chassi ?? a.chassi, model:a.model, serviceLabel:a.service, consultantName:a.consultant, technicianName:p.workshop.technician, roadTestRequired:p.workshop.roadTest, customerWaits:false, washType:'nao', createdAt:'', updatedAt:'' };
}
