import type { PartOrder, PartSchedulingHistory, VehicleFlow } from "@/types/domain";

export type PartTimelineStepState = "done" | "current" | "waiting" | "missing";

export type PartTimelineStep = {
  id: "passage" | "request" | "order" | "invoice" | "arrival" | "destination" | "completion";
  label: string;
  at?: string;
  actor?: string;
  detail: string;
  state: PartTimelineStepState;
};

export type PartTimeline = {
  steps: PartTimelineStep[];
  currentLabel: string;
  durationDays: number;
  completed: boolean;
  cancelled: boolean;
};

function timestampValue(value: unknown) {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    return value.toDate().toISOString();
  }
  return undefined;
}

function timeValue(value?: string) {
  if (!value) return 0;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function latestConfirmedScheduling(history: PartSchedulingHistory[] = []) {
  return history
    .filter((item) => item.action === "agendamento_confirmado")
    .map((item) => ({ ...item, at: timestampValue(item.actionAt) }))
    .filter((item) => item.at)
    .sort((a, b) => timeValue(b.at) - timeValue(a.at))[0];
}

export function buildPartTimeline(order: PartOrder, vehicle?: VehicleFlow, now = new Date()): PartTimeline {
  const passageAt = timestampValue(vehicle?.attendanceStartedAt)
    ?? vehicle?.appointmentDate
    ?? timestampValue(vehicle?.createdAt);
  const requestAt = timestampValue(order.createdAt);
  const orderAt = order.orderDate;
  const invoiceAt = timestampValue(order.invoiceRegisteredAt);
  const status = order.cancellationReason?.trim() ? "cancelado" : order.orderStatus;
  const availabilityAt = timestampValue(order.availableAt)
    ?? (["disponivel", "disponivel_execucao"].includes(status) ? timestampValue(order.orderStatusUpdatedAt) : undefined);
  const scheduling = latestConfirmedScheduling(order.schedulingHistory);
  const destinationAt = status === "disponivel_execucao" || order.executionCompletedAt
    ? availabilityAt
    : scheduling?.at;
  const completionAt = timestampValue(order.executionCompletedAt) ?? timestampValue(order.schedulingCompletedAt);
  const destinationLabel = status === "disponivel_execucao" || order.executionCompletedAt ? "Execução" : "Agendamento";

  const baseSteps: Omit<PartTimelineStep, "state">[] = [
    { id: "passage", label: "Passagem", at: passageAt, actor: vehicle?.attendanceStartedBy, detail: vehicle?.origin === "passante" ? "Entrada como passante" : "Entrada do veículo no fluxo" },
    { id: "request", label: "Solicitação Oficina", at: requestAt, actor: order.requestedBy, detail: "Solicitação de peças criada pela oficina" },
    { id: "order", label: "Pedido Mobis", at: orderAt, detail: order.orderNumber ? `Pedido ${order.orderNumber}` : "Número do pedido não informado" },
    { id: "invoice", label: "Faturamento", at: invoiceAt, actor: order.invoiceRegisteredBy, detail: order.invoiceNumber ? `NF ${order.invoiceNumber}` : "Nota fiscal ainda não informada" },
    { id: "arrival", label: "Chegada", at: availabilityAt, actor: order.availableBy, detail: availabilityAt ? "Peça marcada como disponível" : "Aguardando disponibilidade da peça" },
    { id: "destination", label: "Destino", at: destinationAt, actor: scheduling?.actionBy ?? order.availableBy, detail: destinationAt ? destinationLabel : "Aguardando definição entre agendamento e execução" },
    { id: "completion", label: "Conclusão", at: completionAt, detail: order.executionCompletionReason ?? order.schedulingCompletionReason ?? "Aguardando conclusão do processo" },
  ];

  const highestDone = baseSteps.reduce((highest, step, index) => step.at ? index : highest, -1);
  const currentIndex = status === "cancelado" || highestDone === baseSteps.length - 1 ? -1 : highestDone + 1;
  const steps = baseSteps.map((step, index): PartTimelineStep => ({
    ...step,
    state: step.at ? "done" : index <= highestDone ? "missing" : index === currentIndex ? "current" : "waiting",
  }));
  const start = timeValue(requestAt ?? passageAt);
  const cancellationAt = status === "cancelado" ? timestampValue(order.orderStatusUpdatedAt) : undefined;
  const end = timeValue(completionAt) || timeValue(cancellationAt) || now.getTime();

  return {
    steps,
    currentLabel: status === "cancelado"
      ? "Cancelado"
      : currentIndex >= 0
        ? baseSteps[currentIndex].label
        : "Concluído",
    durationDays: start ? Math.max(0, Math.floor((end - start) / 86400000)) : 0,
    completed: Boolean(completionAt),
    cancelled: status === "cancelado",
  };
}
