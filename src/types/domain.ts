export type UserRole =
  | "admin"
  | "gerente"
  | "chefe_oficina"
  | "garantista"
  | "consultor"
  | "tecnico"
  | "lider_lavagem"
  | "consultor_funilaria"
  | "estoquista"
  | "qualidade"
  | "agendamento"
  | "recepcao";

export type ServiceType =
  | "revisao_01"
  | "revisao_02"
  | "revisao_03"
  | "revisao_04"
  | "revisao_05"
  | "revisao_06"
  | "revisao_07"
  | "revisao_08"
  | "revisao_09"
  | "revisao_10"
  | "diagnostico"
  | "reparo_geral"
  | "recall"
  | "combinado";

export type PriorityLevel = "normal" | "alta";

export type FlowLane =
  | "preparacao_confirmada"
  | "aguardando_servico"
  | "em_servico"
  | "orcamento_complementar"
  | "aguardando_lavagem"
  | "lavagem"
  | "preparacao_entrega"
  | "entregue";

export type VehicleOrigin = "agendado" | "passante";
export type WashType = "simples" | "ducha" | "motor" | "motor_bancos" | "nao";
export type PartAvailability = "sim" | "nao" | "parcial";

export type PartOrderStatus =
  | "solicitado_oficina"
  | "necessidade_identificada"
  | "aguardando_pecas"
  | "pedido_realizado"
  | "back_order"
  | "em_transito"
  | "recebido"
  | "disponivel"
  | "disponivel_execucao"
  | "cancelado";

export type PartOrderSource =
  | "mobis"
  | "natal"
  | "mossoro"
  | "juazeiro"
  | "rede_autorizada";

export type PartOrderKind = "garantia" | "campanha" | "externo";

export type PartSchedulingStatus =
  | "disponivel_agendamento"
  | "agendamento_confirmado"
  | "contato_sem_sucesso"
  | "cliente_sem_disponibilidade";

export type PartSchedulingActionType =
  | "agendamento_confirmado"
  | "contato_sem_sucesso"
  | "cliente_sem_disponibilidade";

export type BodyShopStatus =
  | "aguardando_aprovacao"
  | "aprovado"
  | "pecas_pendentes"
  | "em_servico"
  | "complemento"
  | "finalizado"
  | "aguardando_pagamento"
  | "pago";

export type BodyShopVehicleLocation = "loja" | "prestador";

export interface PartOrderItem {
  id: string;
  partReference?: string;
  partDescription?: string;
}

export interface HyundaiPartCatalogItem {
  reference: string;
  description: string;
  salePrice?: number;
}

export type PartsCounterEntryType = "venda" | "pedido" | "venda_perdida";
export type PartsCounterCustomerType = "PF" | "PJ";
export type PartsCounterOrderStatus =
  | "necessario_pedido"
  | "pedido_realizado"
  | "em_transito"
  | "recebido"
  | "disponivel";

export interface PartsCounterItem {
  id: string;
  partReference: string;
  partDescription: string;
  quantity: number;
  unitPrice: number;
  availableInStock: boolean;
  orderSource?: PartOrderSource;
  orderStatus?: PartsCounterOrderStatus;
  invoiceNumber?: string;
  expectedArrivalDate?: string;
  orderNote?: string;
}

export interface PartsCounterEntry {
  id: string;
  entryType: PartsCounterEntryType;
  occurredOn?: string;
  clientName: string;
  customerType: PartsCounterCustomerType;
  sellerName: string;
  destinationState?: string;
  freightAmount?: number;
  notes?: string;
  items: PartsCounterItem[];
  createdBy?: string;
  updatedBy?: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface PartsSalesGoal {
  id: string;
  month: string;
  targetAmount: number;
  businessDays?: number;
  updatedBy?: string;
  updatedAt: FirestoreTimestamp;
}

export interface PartSchedulingHistory {
  action: PartSchedulingActionType;
  actionAt: FirestoreTimestamp;
  actionBy?: string;
  returnDate?: string;
  contactAttemptAt?: string;
  nextContactAt?: string;
  note?: string;
}
export type BudgetStatus = "aguardando" | "realizado" | "cancelado";

export type PostCaseType =
  | "solicitar_hgsi"
  | "tratar_antes_pesquisa"
  | "nao_solicitar"
  | "fora_base"
  | "pendencia_acordada";

export type TreatmentStatus =
  | "aberto"
  | "em_tratativa"
  | "tratado"
  | "sem_acao";
export type HgsiRequestStatus =
  | "nao_solicitada"
  | "solicitada"
  | "respondida"
  | "bloqueada";

export type FirestoreTimestamp = Date | string;

export interface DeliveryPromiseHistory {
  promisedDeliveryAt: FirestoreTimestamp;
  changedAt: FirestoreTimestamp;
  changedBy?: string;
  note?: string;
}

export interface RoadTestSection {
  date: string;
  kmOut: string;
  kmIn: string;
  departureTime: string;
  arrivalTime: string;
  impressions: [string, string];
  performedBy: string;
  accompaniedByClient?: boolean;
  clientSignatureDataUrl?: string;
  clientSignedAt?: FirestoreTimestamp;
}

export interface RoadTestFormData {
  serviceOrder: string;
  clientRequests: [string, string];
  reception: RoadTestSection;
  internal: RoadTestSection;
  quality: RoadTestSection;
  delivery: RoadTestSection;
  updatedBy?: string;
  updatedAt?: FirestoreTimestamp;
}

export interface UserProfile {
  id: string;
  name: string;
  email?: string;
  role: UserRole;
  allowedPaths?: string[];
  preparationWarranty?: boolean;
  active: boolean;
  mustChangePassword?: boolean;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface InventoryItem {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  stock: number;
  minimum: number;
  ideal: number;
  location: string;
  lastPurchasePrice?: number;
  lastSupplierId?: string;
  lastSupplierName?: string;
  lastPurchaseAt?: FirestoreTimestamp;
  updated?: string;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface InventorySupplier {
  id: string;
  name: string;
  contact?: string;
  phone?: string;
  email?: string;
  itemIds: string[];
  active: boolean;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export type AgendaItemKind = "task" | "event" | "meeting";
export type AgendaRecurrence = "none" | "daily" | "weekly" | "monthly";

export interface AgendaItem {
  id: string;
  title: string;
  kind: AgendaItemKind;
  date: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  recurrence: AgendaRecurrence;
  recurrenceWeekdays?: number[];
  recurrenceMonthDays?: number[];
  ownerId: string;
  ownerName: string;
  participantIds?: string[];
  participantNames?: string[];
  team?: string;
  location?: string;
  description?: string;
  color?: string;
  completed?: boolean;
  completedDates?: string[];
  blocksSchedule?: boolean;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export type ActionPlanPriority = "low" | "medium" | "high";
export type ActionPlanStatus = "planned" | "in_progress" | "completed";
export type ActionPlanStepStatus = "planned" | "in_progress" | "completed";

export interface ActionPlanStep {
  id: string;
  title: string;
  dueDate?: string;
  responsibleId?: string;
  responsibleName?: string;
  status: ActionPlanStepStatus;
  observations?: string;
}

export interface ActionPlan {
  id: string;
  title: string;
  objective: string;
  action: string;
  expectedResult?: string;
  priority: ActionPlanPriority;
  status: ActionPlanStatus;
  dueDate?: string;
  responsibleIds: string[];
  responsibleNames: string[];
  createdBy: string;
  createdByName: string;
  observations?: string;
  steps?: ActionPlanStep[];
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface ImportBatch {
  id: string;
  sourceFileName: string;
  sourceKind: "agenda" | "hgsi_records" | "hgsi_answers";
  importedBy?: string;
  importedAt: FirestoreTimestamp;
  totalRows: number;
  notes?: string;
}

export interface Appointment {
  id: string;
  importBatchId?: string;
  importedEventId?: string;
  appointmentDate: string;
  appointmentTime?: string;
  clientName: string;
  phone?: string;
  plate: string;
  chassi?: string;
  model?: string;
  consultantId?: string;
  consultantName?: string;
  serviceType: ServiceType;
  importedNotes?: string;
  rawPayload?: Record<string, unknown>;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface Preparation {
  id: string;
  appointmentId: string;
  technicianId?: string;
  priority: PriorityLevel;
  roadTestRequired: boolean;
  chiefPresenceRequired: boolean;
  internalNote?: string;
  confirmedAt?: FirestoreTimestamp;
  confirmedBy?: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface VehicleFlow {
  receptionArrivedAt?: FirestoreTimestamp;
  receptionStartedAt?: FirestoreTimestamp;
  receptionLocation?: string;
  receptionUpdatedBy?: string;
  receptionContactAt?: FirestoreTimestamp;
  receptionContactOutcome?: string;
  receptionContactNote?: string;
  receptionNextDate?: string;
  id: string;
  appointmentId?: string;
  origin: VehicleOrigin;
  currentLane: FlowLane;
  appointmentDate?: string;
  appointmentTime?: string;
  clientName?: string;
  phone?: string;
  plate?: string;
  chassi?: string;
  model?: string;
  serviceLabel?: string;
  consultantName?: string;
  technicianName?: string;
  priority?: PriorityLevel;
  importedNotes?: string;
  roadTestRequired?: boolean;
  roadTestDone?: boolean;
  roadTestForm?: RoadTestFormData;
  chiefPresenceRequired?: boolean;
  customerWaits: boolean;
  customerWaitsUpdatedBy?: string;
  customerWaitsUpdatedAt?: FirestoreTimestamp;
  promisedDeliveryAt?: FirestoreTimestamp;
  promiseHistory?: DeliveryPromiseHistory[];
  attendanceStartedAt?: FirestoreTimestamp;
  attendanceStartedBy?: string;
  washType: WashType;
  receiveNote?: string;
  serviceCompleted?: boolean;
  washingAdvanced?: boolean;
  washDone?: boolean;
  budgetStatus?: BudgetStatus;
  budgetRequestedBy?: string;
  budgetQuotedBy?: string;
  budgetAuthorized?: boolean;
  partAvailability?: PartAvailability;
  partsNote?: string;
  deliveredAt?: FirestoreTimestamp;
  readyForDeliveryAt?: FirestoreTimestamp;
  deliveredOnTime?: boolean;
  partsOrdered?: boolean;
  internalNps?: number;
  hasPendingIssue?: boolean;
  futureNote?: string;
  noShow?: boolean;
  noShowAt?: FirestoreTimestamp;
  vehicleImmobilized?: boolean;
  immobilizationReason?: "aguardando_pecas" | "aguardando_decisao";
  immobilizationUpdatedBy?: string;
  immobilizationUpdatedAt?: FirestoreTimestamp;
  status: "ativo" | "entregue" | "cancelado";
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface FlowEvent {
  id: string;
  vehicleFlowId: string;
  fromLane?: FlowLane;
  toLane: FlowLane;
  actionBy?: string;
  actionNote?: string;
  createdAt: FirestoreTimestamp;
}

export interface BodyShopProcess {
  id: string;
  serviceOrder?: string;
  entryDate?: string;
  documents?: string;
  claimNumber?: string;
  customerCode?: string;
  clientName: string;
  insurer?: string;
  plate?: string;
  model?: string;
  year?: string;
  color?: string;
  vehicleImmobilized?: boolean;
  vehicleLocation?: BodyShopVehicleLocation;
  totalValue?: number;
  status: BodyShopStatus;
  billingDate?: string;
  invoiceSentDate?: string;
  paymentDate?: string;
  receiptMonth?: string;
  paidValue?: number;
  deductibleValue?: number;
  partsRequested?: boolean;
  partsNote?: string;
  workshopVehicleFlowId?: string;
  sentToWorkshopAt?: FirestoreTimestamp;
  note?: string;
  createdBy?: string;
  updatedBy?: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface ComplementaryBudget {
  id: string;
  vehicleFlowId: string;
  requestedBy?: string;
  quotedBy?: string;
  partAvailability?: PartAvailability;
  partsNote?: string;
  status: BudgetStatus;
  createdAt: FirestoreTimestamp;
  completedAt?: FirestoreTimestamp;
}

export interface PartOrder {
  id: string;
  vehicleFlowId: string;
  plate?: string;
  chassi?: string;
  phone?: string;
  customerId?: string;
  clientName?: string;
  consultantName?: string;
  technicianName?: string;
  orderKind?: PartOrderKind;
  parts?: PartOrderItem[];
  partReference?: string;
  partDescription?: string;
  orderStatus: PartOrderStatus;
  orderStatusUpdatedAt?: FirestoreTimestamp;
  orderSource?: PartOrderSource;
  orderNumber?: string;
  orderVor?: boolean;
  orderDate?: string;
  invoiceNumber?: string;
  invoiceRegisteredAt?: FirestoreTimestamp;
  invoiceRegisteredBy?: string;
  expectedArrivalDate?: string;
  cancellationReason?: string;
  vehicleImmobilized?: boolean;
  schedulingStatus?: PartSchedulingStatus;
  scheduledReturnDate?: string;
  contactAttemptAt?: string;
  nextContactAt?: string;
  schedulingNote?: string;
  schedulingUpdatedBy?: string;
  schedulingUpdatedAt?: FirestoreTimestamp;
  schedulingHistory?: PartSchedulingHistory[];
  schedulingCompletedAt?: FirestoreTimestamp;
  schedulingCompletionReason?: string;
  schedulingCompletionVehicleFlowId?: string;
  schedulingCompletionDate?: string;
  availableAt?: FirestoreTimestamp;
  availableBy?: string;
  executionCompletedAt?: FirestoreTimestamp;
  executionCompletionReason?: string;
  executionCompletionLane?: FlowLane;
  requestedBy?: string;
  updatedBy?: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface Delivery {
  id: string;
  vehicleFlowId: string;
  deliveredAt: FirestoreTimestamp;
  deliveredOnTime?: boolean;
  partsOrdered: boolean;
  internalNps?: number;
  hasPendingIssue?: boolean;
  futureNote?: string;
  createdBy?: string;
  createdAt: FirestoreTimestamp;
}

export interface PostServiceCase {
  id: string;
  vehicleFlowId: string;
  sourceMonth?: string;
  clientName?: string;
  plate?: string;
  chassi?: string;
  osNumber?: string;
  serviceLabel?: string;
  consultantName?: string;
  caseType: PostCaseType;
  pendingDescription?: string;
  treatmentBy?: string;
  customerObservation?: string;
  gpvRequired?: boolean;
  treatmentStatus: TreatmentStatus;
  hgsiRequestAllowed: boolean;
  hgsiRequestStatus: HgsiRequestStatus;
  assignedTo?: string;
  createdAt: FirestoreTimestamp;
  updatedAt: FirestoreTimestamp;
}

export interface HgsiRecord {
  id: string;
  importBatchId?: string;
  chassi: string;
  osNumber: string;
  recordStatus: string;
  isValidRecord: boolean;
  sourceMonth?: string;
  rawPayload?: Record<string, unknown>;
  importedAt: FirestoreTimestamp;
}

export interface HgsiAnswer {
  id: string;
  importBatchId?: string;
  questionnaireId?: string;
  chassi?: string;
  osNumber?: string;
  responseStatus?: string;
  sourceMonth?: string;
  consultantId?: string;
  serviceDate?: string;
  answerDate?: string;
  nps?: number;
  recommendation?: boolean;
  installationScore?: number;
  consultantScore?: number;
  deadlineScore?: number;
  serviceQualityScore?: number;
  priceAlignmentScore?: number;
  washScore?: number;
  correctServiceScore?: number;
  correctService?: boolean;
  rawPayload?: Record<string, unknown>;
  importedAt: FirestoreTimestamp;
}
