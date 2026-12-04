const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function loadTimeline() {
  const mod = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync("src/lib/parts-timeline.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("require", "module", "exports", source)(require, mod, mod.exports);
  return mod.exports;
}

const { buildPartTimeline } = loadTimeline();

test("timeline joins passage, workshop request, Mobis order, invoice, arrival and scheduling", () => {
  const timeline = buildPartTimeline({
    id: "order-1",
    vehicleFlowId: "vehicle-1",
    orderStatus: "disponivel",
    orderNumber: "25001",
    orderDate: "2026-11-02",
    invoiceNumber: "1554899",
    invoiceRegisteredAt: "2026-11-05T11:00:00Z",
    invoiceRegisteredBy: "Maria",
    availableAt: "2026-11-08T13:00:00Z",
    availableBy: "João",
    schedulingHistory: [{ action: "agendamento_confirmado", actionAt: "2026-11-09T14:00:00Z", actionBy: "Ana" }],
    schedulingCompletedAt: "2026-11-09T14:00:00Z",
    schedulingCompletionReason: "Agendamento confirmado",
    requestedBy: "Carlos",
    createdAt: "2026-11-01T10:00:00Z",
    updatedAt: "2026-11-09T14:00:00Z",
  }, {
    id: "vehicle-1",
    status: "ativo",
    attendanceStartedAt: "2026-10-31T09:00:00Z",
    attendanceStartedBy: "Recepção",
  }, new Date("2026-11-10T10:00:00Z"));

  assert.equal(timeline.currentLabel, "Concluído");
  assert.equal(timeline.completed, true);
  assert.equal(timeline.durationDays, 8);
  assert.deepEqual(timeline.steps.map((step) => step.state), Array(7).fill("done"));
  assert.equal(timeline.steps[5].detail, "Agendamento");
});

test("execution availability has Oficina destination and legacy gaps stay explicit", () => {
  const timeline = buildPartTimeline({
    id: "order-2",
    vehicleFlowId: "vehicle-2",
    orderStatus: "disponivel_execucao",
    invoiceNumber: "999",
    availableAt: "2026-11-08T13:00:00Z",
    availableBy: "Estoque",
    requestedBy: "Oficina",
    createdAt: "2026-11-01T10:00:00Z",
    updatedAt: "2026-11-08T13:00:00Z",
  }, undefined, new Date("2026-11-10T10:00:00Z"));

  assert.equal(timeline.currentLabel, "Conclusão");
  assert.equal(timeline.steps[2].state, "missing");
  assert.equal(timeline.steps[3].state, "missing");
  assert.equal(timeline.steps[5].state, "done");
  assert.equal(timeline.steps[5].detail, "Execução");
  assert.equal(timeline.steps[6].state, "current");
});

test("cancelled timeline stops its duration on the cancellation date", () => {
  const timeline = buildPartTimeline({
    id: "order-3",
    vehicleFlowId: "vehicle-3",
    orderStatus: "cancelado",
    cancellationReason: "Cliente não aprovou",
    orderStatusUpdatedAt: "2026-11-04T10:00:00Z",
    createdAt: "2026-11-01T10:00:00Z",
    updatedAt: "2026-11-04T10:00:00Z",
  }, undefined, new Date("2026-12-01T10:00:00Z"));

  assert.equal(timeline.cancelled, true);
  assert.equal(timeline.currentLabel, "Cancelado");
  assert.equal(timeline.durationDays, 3);
});
