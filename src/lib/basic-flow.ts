import type { FlowLane, UserRole, VehicleFlow } from "@/types/domain";

export const basicLanes: { id: FlowLane; label: string }[] = [
  { id: "preparacao_confirmada", label: "Agendamento do Dia" },
  { id: "aguardando_servico", label: "Aguardando Serviço" },
  { id: "em_servico", label: "Em Serviço" },
  { id: "orcamento_complementar", label: "Orçamento Complementar" },
  { id: "aguardando_lavagem", label: "Aguardando Lavagem" },
  { id: "lavagem", label: "Lavagem" },
  { id: "preparacao_entrega", label: "Preparação de Entrega" },
  { id: "entregue", label: "Entregue" },
];
export const basicConsultants = ["Cleverton", "Eliane", "Rosangela", "Luan", "Maicon"];
export function clientWhatsappUrl(phone?: string): string | undefined {
  const digits = (phone ?? "").replace(/\D/g, "");
  const number = /^\d{10,11}$/.test(digits) ? `55${digits}` : digits;
  return /^55[1-9]\d{9,10}$/.test(number) ? `https://wa.me/${number}` : undefined;
}
export const basicTechnicians = ["Hernando", "Elimarcos", "Wesley", "Ayslan", "Gilvan", "Nathan", "Igo"];
export function basicTargets(vehicle: VehicleFlow): FlowLane[] {
  const finish: FlowLane = vehicle.washType !== "nao" && !vehicle.washDone ? "aguardando_lavagem" : "preparacao_entrega";
  switch (vehicle.currentLane) {
    case "preparacao_confirmada": return ["aguardando_servico"];
    case "aguardando_servico": return ["em_servico"];
    case "em_servico": return [finish, "orcamento_complementar"];
    case "orcamento_complementar": return ["aguardando_servico", finish];
    case "aguardando_lavagem": return ["lavagem"];
    case "lavagem": {
      const origin = (vehicle as VehicleFlow & { advancedWashReturnLane?: FlowLane }).advancedWashReturnLane;
      return [vehicle.washingAdvanced && !vehicle.serviceCompleted
        ? origin === "orcamento_complementar" ? origin : "aguardando_servico"
        : "preparacao_entrega"];
    }
    case "preparacao_entrega": return ["entregue"];
    default: return [];
  }
}
export function canOperateBasic(role: UserRole | undefined, lane: FlowLane) {
  if (role && ["admin", "gerente", "chefe_oficina"].includes(role)) return true;
  if (["preparacao_confirmada", "preparacao_entrega", "orcamento_complementar"].includes(lane)) return role === "consultor" || role === "consultor_funilaria";
  if (["aguardando_lavagem", "lavagem"].includes(lane)) return role === "lider_lavagem";
  return role === "tecnico";
}
export function isCurrentDayAppointment(vehicle: VehicleFlow, today: string) {
  return vehicle.currentLane !== "preparacao_confirmada" || vehicle.appointmentDate === today;
}
export function basicFlowDayVehicles(vehicles: VehicleFlow[], day: string, today: string) {
  return vehicles.filter(vehicle => isCurrentDayAppointment(vehicle, today)
    && !(vehicle.status === "ativo" && vehicle.appointmentDate && vehicle.appointmentDate > day));
}
// Preview only: keep future bookings out of today's metrics and walk-in checks.
export function upcomingAppointments(vehicles: VehicleFlow[], day: string, today: string) {
  if (day < today) return [];
  return vehicles.filter(v => v.status === "ativo" && v.currentLane === "preparacao_confirmada"
    && !!v.appointmentDate && v.appointmentDate > today
    && (day === today || v.appointmentDate === day));
}
export function localDay(reference = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(reference);
}

export function isBasicNoShow(vehicle: VehicleFlow, now: Date): boolean {
  if (vehicle.status !== "ativo" || vehicle.currentLane !== "preparacao_confirmada"
    || vehicle.origin === "passante" || vehicle.vehicleImmobilized
    || vehicle.appointmentDate !== localDay(now) || vehicle.attendanceStartedAt || vehicle.receptionArrivedAt) return false;
  const scheduled = flowSequenceTime(vehicle);
  return Number.isFinite(scheduled) && now.getTime() - scheduled > 60 * 60 * 1000;
}

export function visibleByImmobilization(vehicles: VehicleFlow[], onlyImmobilized: boolean): VehicleFlow[] {
  return vehicles.filter(vehicle => onlyImmobilized
    ? vehicle.status === "ativo" && vehicle.vehicleImmobilized === true
    : !vehicle.vehicleImmobilized);
}

function flowTimestamp(value: unknown): number | undefined {
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value)
    : value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function" ? value.toDate()
      : value && typeof value === "object" && "seconds" in value && typeof value.seconds === "number" ? new Date(value.seconds * 1000) : null;
  return date instanceof Date && Number.isFinite(date.getTime()) ? date.getTime() : undefined;
}

export function deliveryIndicators(vehicles: VehicleFlow[], day: string) {
  vehicles = [...new Map(vehicles.map(v => [v.id, v])).values()];
  const pending = vehicles.filter(v => v.status === "ativo" && v.currentLane === "preparacao_entrega");
  const readyDay = (v: VehicleFlow) => {
    const timestamp = flowTimestamp(v.readyForDeliveryAt);
    return timestamp === undefined ? "" : localDay(new Date(timestamp));
  };
  return {
    previous: pending.filter(v => readyDay(v) && readyDay(v) < day),
    today: pending.filter(v => readyDay(v) === day),
    unknown: pending.filter(v => !readyDay(v)),
    delivered: vehicles.filter(v => {
      const timestamp = flowTimestamp(v.deliveredAt);
      return v.status === "entregue" && timestamp !== undefined && localDay(new Date(timestamp)) === day;
    }),
  };
}

export function activeFlowBreakdown(active: VehicleFlow[], day: string) {
  const origins = [
    { id: "agendados", label: "Agendados", items: [] as VehicleFlow[] },
    { id: "passantes", label: "Passantes", items: [] as VehicleFlow[] },
    { id: "anteriores", label: "Dias anteriores", items: [] as VehicleFlow[] },
    { id: "origem_indefinida", label: "Origem/data não identificada", items: [] as VehicleFlow[] },
  ];
  const services = [
    { id: "revisao", label: "Revisões", items: [] as VehicleFlow[] },
    { id: "diagnostico", label: "Diagnósticos", items: [] as VehicleFlow[] },
    { id: "reparo", label: "Reparos gerais", items: [] as VehicleFlow[] },
    { id: "embelezamento", label: "Embelezamento", items: [] as VehicleFlow[] },
  ];
  for (const vehicle of active) {
    const date = vehicle.appointmentDate ?? "";
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
      && new Date(date).toISOString().slice(0, 10) === date;
    const origin = validDate && date < day ? 2 : validDate && date === day
      ? vehicle.origin === "passante" ? 1 : vehicle.origin === "agendado" ? 0 : 3 : 3;
    origins[origin].items.push(vehicle);
    const label = (vehicle.serviceLabel ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    // Recall and Combinado belong to repairs, even when another service is mentioned.
    // General repairs also covers legacy labels outside the three specific categories.
    const service = /recall|combinado/i.test(label) ? 2 : /revis/i.test(label) ? 0 : /diagn/i.test(label) ? 1 : /reparo/i.test(label) ? 2
      : /embelez|lavagem|ducha/i.test(label) ? 3 : 2;
    services[service].items.push(vehicle);
  }
  return {
    origins: origins.filter((group, index) => index < 3 || group.items.length > 0),
    services,
  };
}

export function flowSequenceTime(vehicle: VehicleFlow): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(vehicle.appointmentTime ?? "");
  const scheduled = match && Number(match[1]) <= 23 && Number(match[2]) <= 59 && /^\d{4}-\d{2}-\d{2}$/.test(vehicle.appointmentDate ?? "")
    ? flowTimestamp(`${vehicle.appointmentDate}T${match[1].padStart(2, "0")}:${match[2]}:00-03:00`) : undefined;
  if (vehicle.currentLane === "preparacao_confirmada") return scheduled ?? Infinity;
  const received = flowTimestamp(vehicle.attendanceStartedAt)
    ?? (vehicle.origin === "passante" ? flowTimestamp(vehicle.createdAt) : undefined);
  if (vehicle.origin === "passante") return received ?? scheduled ?? Infinity;
  if (received === undefined) return scheduled ?? Infinity;
  return scheduled === undefined ? received : Math.max(scheduled, received);
}

export function sortFlowLane(vehicles: VehicleFlow[], day: string): VehicleFlow[] {
  const ordered = [...vehicles].sort((left, right) => {
    const a = flowSequenceTime(left), b = flowSequenceTime(right);
    if (left.currentLane === "aguardando_lavagem" && right.currentLane === "aguardando_lavagem") {
      const oldA = Number(Number.isFinite(a) && localDay(new Date(a)) < day);
      const oldB = Number(Number.isFinite(b) && localDay(new Date(b)) < day);
      if (oldA !== oldB) return oldB - oldA;
      const origin = Number(left.origin === "passante") - Number(right.origin === "passante");
      if (origin) return origin;
    }
    if (a !== b) return a < b ? -1 : 1;
    if (left.currentLane === "aguardando_lavagem" && right.currentLane === "aguardando_lavagem") {
      const wash = Number(right.washType === "simples") - Number(left.washType === "simples");
      if (wash) return wash;
    }
    return left.id.localeCompare(right.id);
  });
  if (!ordered.every(vehicle => vehicle.currentLane === "aguardando_servico")) return ordered;
  // Each round keeps time priority but allows only one vehicle per consultant.
  const counts = new Map<string, number>();
  const rounds: VehicleFlow[][] = [];
  for (const vehicle of ordered) {
    const consultant = (vehicle.consultantName ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
    const round = counts.get(consultant) ?? 0;
    (rounds[round] ??= []).push(vehicle);
    counts.set(consultant, round + 1);
  }
  return rounds.flat();
}
