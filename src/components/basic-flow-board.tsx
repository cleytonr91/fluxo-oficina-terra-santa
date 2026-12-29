"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ManualOsButton } from "@/components/manual-os-button";
import { AppHeader } from "@/components/app-header";
import { useAuth } from "@/context/auth-context";
import { activeFlowBreakdown, basicConsultants, basicFlowDayVehicles, basicLanes, basicTargets, basicTechnicians, canOperateBasic, clientWhatsappUrl, deliveryIndicators, isBasicNoShow, localDay, sortFlowLane, upcomingAppointments, visibleByImmobilization } from "@/lib/basic-flow";
import { BasicMoveInput, moveBasicVehicle, createBasicFlowSubscription } from "@/services/basic-flow";
import { canAddBasicWalkIn } from "@/services/basic-walk-in";
import type { FlowLane, VehicleFlow, WashType } from "@/types/domain";
import styles from "./basic-flow-board.module.css";

const ChipDetailsModal = dynamic(() => import("@/components/chip-details-modal").then(module => module.ChipDetailsModal));
const BasicWalkInModal = dynamic(() => import("@/components/basic-walk-in-modal").then(module => module.BasicWalkInModal));

const washes: Record<WashType, string> = { nao: "Sem lavagem", simples: "Lavagem simples", ducha: "Ducha", motor: "Lavagem de motor", motor_bancos: "Motor + bancos" };
function time(value: unknown) {
  if (!value) return "-";
  const date: Date = value instanceof Date ? value : typeof value === "string" ? new Date(value)
    : typeof value === "object" && "toDate" in value && typeof value.toDate === "function" ? value.toDate()
      : typeof value === "object" && "seconds" in value && typeof value.seconds === "number" ? new Date(value.seconds * 1000) : new Date(NaN);
  if (!Number.isFinite(date.getTime())) return "-";
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function dateValue(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value)
    : typeof value === "object" && "toDate" in value && typeof value.toDate === "function" ? value.toDate()
      : typeof value === "object" && "seconds" in value && typeof value.seconds === "number" ? new Date(value.seconds * 1000) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}
export function BasicFlowBoard() {
  const { profile, user } = useAuth();
  const [day, setDay] = useState(localDay);
  const [vehicles, setVehicles] = useState<VehicleFlow[]>([]);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [search, setSearch] = useState("");
  const [consultant, setConsultant] = useState("");
  const [selected, setSelected] = useState<VehicleFlow | null>(null);
  const [form, setForm] = useState<BasicMoveInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [technicianFilter, setTechnicianFilter] = useState("");
  const [metric, setMetric] = useState("todos");
  const [now, setNow] = useState(() => new Date());
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [detail, setDetail] = useState<{ vehicle: VehicleFlow; parts: boolean; budget?: boolean } | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const lock = useRef(false);
  const today = localDay(now);
  const selectedDay = useRef(day);
  const previousToday = useRef(today);
  useEffect(() => {
    if (selectedDay.current === previousToday.current && previousToday.current !== today) {
      selectedDay.current = today;
      setDay(today);
    }
    previousToday.current = today;
  }, [today]);
  useEffect(() => { selectedDay.current = day; }, [day]);
  const connection = useRef<ReturnType<typeof createBasicFlowSubscription> | null>(null);
  useEffect(() => {
    let alive = true;
    // Defer startup so a discarded Strict Mode mount never opens a listener.
    const timer = window.setTimeout(() => {
      setReady(false); setVehicles([]); setError(""); setLastSync(null);
      if (!user?.uid) return;
      connection.current = createBasicFlowSubscription(selectedDay.current, data => { if (alive) { setVehicles(data); setReady(true); setError(""); setLastSync(new Date()); } }, failure => { if (alive) { setError(failure.message); setReady(false); } }, today, user.uid);
    }, 0);
    return () => { alive = false; window.clearTimeout(timer); connection.current?.stop(); connection.current = null; };
  }, [today, user?.uid]);
  useEffect(() => {
    connection.current?.setDay(day);
  }, [day]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const dayVehicles = basicFlowDayVehicles(vehicles, day, today);
  function matchesFilters(v: VehicleFlow) {
    if (consultant && v.consultantName !== consultant) return false;
    if (technicianFilter && v.technicianName !== technicianFilter) return false;
    return `${v.clientName ?? ""} ${v.plate ?? ""} ${v.chassi ?? ""}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  }
  const filtered = dayVehicles.filter(matchesFilters);
  const upcoming = new Set(upcomingAppointments(vehicles, day, today).filter(matchesFilters));
  const noShows = filtered.filter(v => isBasicNoShow(v, now));
  const active = filtered.filter(v => !v.vehicleImmobilized && v.status === "ativo" && !noShows.includes(v));
  const deliveries = deliveryIndicators(filtered, day);
  const attention = (v: VehicleFlow) => v.status === "ativo" && (v.customerWaits || v.priority === "alta" || v.budgetStatus === "aguardando" || v.roadTestRequired || (dateValue(v.promisedDeliveryAt)?.getTime() ?? Infinity) < now.getTime());
  const breakdown = activeFlowBreakdown(active, day);
  const statusGroups = [
    { id: "noShow", label: "No-show", items: noShows },
    { id: "attention", label: "Em atenção", items: active.filter(attention) },
    { id: "immobilized", label: "Imobilizados", items: visibleByImmobilization(filtered, true) },
    { id: "readyPrevious", label: "Prontos — dias anteriores", items: deliveries.previous },
    { id: "readyToday", label: "Prontos — hoje", items: deliveries.today },
    { id: "delivered", label: "Entregues aos clientes", items: deliveries.delivered },
  ];
  const groups = [...breakdown.origins, ...breakdown.services, ...statusGroups];
  const visible = visibleByImmobilization(metric === "todos" ? [...filtered, ...upcoming] : metric === "readyUnknown" ? deliveries.unknown : groups.find(group => group.id === metric)?.items ?? [], metric === "immobilized");
  const visibleNoShows = sortFlowLane(noShows.filter(v => visible.includes(v)), day);
  const loadingMessage = error ? "Carregamento interrompido. Confira o aviso acima." : "Carregando veículos...";
  function metricLine(group: typeof groups[number]) {
    return <button key={group.id} className={`metric-line-btn ${metric === group.id ? "selected" : ""}`} type="button" onClick={() => setMetric(metric === group.id ? "todos" : group.id)}><span>{group.label}</span><b>{group.items.length}</b></button>;
  }
  function open(vehicle: VehicleFlow) {
    setSelected(vehicle); setModalError("");
    const technician = profile?.role === "tecnico" ? basicTechnicians.find(name => profile.name.toLowerCase().split(" ").includes(name.toLowerCase())) : undefined;
    setForm({ vehicleId: vehicle.id, from: vehicle.currentLane, to: basicTargets(vehicle)[0] ?? vehicle.currentLane,
      actor: profile?.name ?? "", actorId: user?.uid ?? "", consultant: vehicle.consultantName ?? "", technician: technician ?? vehicle.technicianName ?? "",
      roadTestDone: vehicle.roadTestDone, washType: vehicle.washType ?? "nao", promised: "", note: "", customerWaits: vehicle.customerWaits ?? false, onTime: true, pending: false, nps: "" });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form || lock.current || !ready || !online) return;
    lock.current = true; setSaving(true); setModalError("");
    try { await moveBasicVehicle(form); setSelected(null); setForm(null); }
    catch (failure) { setModalError(failure instanceof Error ? failure.message : "Não foi possível salvar. Confira o quadro antes de tentar novamente."); }
    finally { lock.current = false; setSaving(false); }
  }
  function card(vehicle: VehicleFlow) {
    const received = dateValue(vehicle.attendanceStartedAt) ?? (vehicle.origin === "passante" ? dateValue(vehicle.createdAt) : null);
    const promise = dateValue(vehicle.promisedDeliveryAt);
    const late = promise && promise < now && vehicle.status === "ativo";
    const progress = promise && received && promise > received ? Math.min(100, Math.max(0, (now.getTime() - received.getTime()) / (promise.getTime() - received.getTime()) * 100)) : 0;
    const days = received ? Math.max(0, Math.floor((now.getTime() - received.getTime()) / 86400000)) : "-";
    const future = upcoming.has(vehicle);
    const canMove = !future && canOperateBasic(profile?.role, vehicle.currentLane) && basicTargets(vehicle).length > 0;
    const serviceClass = /embelez/i.test(vehicle.serviceLabel ?? "") ? "embelezamento" : /diagn/i.test(vehicle.serviceLabel ?? "") ? "diagnostico" : /reparo/i.test(vehicle.serviceLabel ?? "") ? "reparo" : /revis/i.test(vehicle.serviceLabel ?? "") ? "revisao" : "";
    const plate = vehicle.plate && !/^(null|undefined)$/i.test(vehicle.plate.trim()) ? vehicle.plate.trim().toUpperCase() : "";
    const compactPlate = plate.replace(/[\s-]/g, "");
    const plateContent = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(compactPlate)
      ? <><span>{compactPlate.slice(0, 3)}</span><span>{compactPlate.slice(3)}</span></>
      : <span className={styles.otherPlate}>{plate}</span>;
    return <article className={`chip flow-chip ${serviceClass}`} key={vehicle.id} tabIndex={0} aria-label={`Informações de ${vehicle.clientName}`} onDoubleClick={() => setDetail({ vehicle, parts: false })} onKeyDown={event => { if (event.key === "Enter" && event.target === event.currentTarget) setDetail({ vehicle, parts: false }); }}>
<div className="chip-top"><div><h3 className="client">{clientWhatsappUrl(vehicle.phone) ? <a className="client-link" href={clientWhatsappUrl(vehicle.phone)} target="_blank" rel="noopener noreferrer" title="Abrir WhatsApp do cliente" onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>{vehicle.clientName || "Sem nome"}</a> : vehicle.clientName || "Sem nome"}</h3><p className="model">{vehicle.model || "Modelo não informado"}</p></div><span className={plate ? styles.mercosulPlate : styles.missingPlate} aria-label={plate ? `Placa ${plate}` : "Sem placa"}>{plate ? <><span className={styles.plateHeader} aria-hidden="true"><small>MERCOSUL</small><b>BRASIL</b><i className={styles.brazilFlag} /></span><strong className={styles.plateNumber}>{plateContent}</strong></> : "Sem placa"}</span></div>
      <div className="tag-row"><span className="tag">{vehicle.serviceLabel || "Serviço não informado"}</span>
        {vehicle.appointmentDate && vehicle.appointmentDate < day && <span className="tag previous-day">Dia anterior</span>}
        {future && <span className="tag">Agendado para {vehicle.appointmentDate?.split("-").reverse().join("/")}</span>}
        {vehicle.origin === "passante" && <span className="tag warn">Passante</span>}
        {vehicle.roadTestRequired && <span className={`tag ${typeof vehicle.roadTestDone !== "boolean" ? "warn" : vehicle.roadTestDone ? "good" : "bad"}`}>{typeof vehicle.roadTestDone !== "boolean" ? "Teste solicitado" : vehicle.roadTestDone ? "Teste realizado" : "Teste não realizado"}</span>}
        {vehicle.priority === "alta" && <span className="tag bad">Alta</span>}
        <span className={`tag ${vehicle.washDone ? "good" : vehicle.washType === "nao" ? "bad" : ""}`}>{washes[vehicle.washType] ?? "Lavagem não informada"}{vehicle.washDone ? " 👍" : vehicle.washType === "nao" ? " 👎" : ""}</span>
        {vehicle.currentLane === "orcamento_complementar" && vehicle.budgetStatus === "realizado" && vehicle.partAvailability && <span className={`tag ${vehicle.partAvailability === "sim" ? "good" : vehicle.partAvailability === "nao" ? "bad" : "warn"}`}>Peças: {{ sim: "em estoque", nao: "sem estoque", parcial: "estoque parcial" }[vehicle.partAvailability]}</span>}
        {noShows.includes(vehicle) && <span className="tag bad">NO-SHOW</span>}
        {vehicle.budgetAuthorized && <span className="tag good">ORÇ Complementar 👍</span>}
        {vehicle.vehicleImmobilized && <span className="tag bad">Imobilizado · {vehicle.immobilizationReason === "aguardando_pecas" ? "Aguardando Peças" : "Aguardando Decisão"}</span>}
        {vehicle.customerWaits && <span className="tag warn" title="Cliente aguardando na loja"><span aria-hidden="true">⌛</span> Cliente aguarda</span>}
        <ManualOsButton vehicle={vehicle} noShow={noShows.includes(vehicle)} />
        {vehicle.partsOrdered && <button type="button" className="tag" onDoubleClick={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setDetail({ vehicle, parts: true }); }}>Peças</button>}
      </div>
      <div className="chip-compact-details"><div><span>Consultor:</span> {vehicle.consultantName || "-"}</div><div><span>Técnico:</span> {vehicle.technicianName || "-"}</div><div className={styles.chipTimes}>
        {vehicle.origin !== "passante" && <div title={vehicle.appointmentDate || undefined}><span>Agendado:</span> {vehicle.appointmentTime || "-"}</div>}
        {vehicle.currentLane !== "preparacao_confirmada" && <div title={received ? time(received) : undefined}><span>Recebido:</span> {received?.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) || "-"}</div>}
      </div></div>
      {vehicle.vehicleImmobilized ? <div className="immobilized-stay"><strong><b>{days}</b><small>dias</small></strong></div> : promise && <div className={`time-bar ${late ? "late" : ""}`}><div className="time-bar-top"><span>Previsão de entrega</span><strong>{time(vehicle.promisedDeliveryAt)}</strong></div><div className="time-track"><span style={{ width: `${progress}%` }} /></div></div>}
      {vehicle.currentLane === "orcamento_complementar" && profile?.role === "estoquista" && <button className="primary-btn" type="button" disabled={!ready || !online} onDoubleClick={event => event.stopPropagation()} onClick={() => setDetail({ vehicle, parts: false, budget: true })}>{vehicle.budgetStatus === "realizado" ? "Ver orçamento" : "Registrar orçamento"}</button>}
      {canMove && <button className="chip-move-btn" aria-label={`Mover ${vehicle.clientName || "veículo"}`} title="Mover para próxima etapa" disabled={!ready || !online} onDoubleClick={event => event.stopPropagation()} onClick={() => open(vehicle)}>→</button>}
    </article>;
  }
  return <div className="app-shell" data-flow-mode="basic-restored">
    <AppHeader title="Fluxo da Oficina" status={<div role="status" className={`realtime-status header-realtime-status ${error || !online ? "offline" : ""}`}>{(!online || error || !ready) && <span>{!online ? "Sem conexão · movimentações bloqueadas" : error ? "Carregamento interrompido" : "Carregando quadro"}</span>}<strong>{error ? "Confira o aviso abaixo" : lastSync ? `Atualizado ${lastSync.toLocaleTimeString("pt-BR")}` : "Aguarde..."}</strong></div>}
      flowControls={<>{canAddBasicWalkIn(profile?.role) && <button type="button" className="primary-btn" disabled={!ready || !online || day !== today} onClick={() => setWalkIn(true)}>+ Passante</button>}<label className="date-field"><span>Data</span><input type="date" value={day} onChange={e => { if (e.target.value && e.target.value !== day) { setReady(false); setVehicles([]); setDay(e.target.value); } }} /></label></>} />
    <main className={`flow-page ${styles.restored}`}>
    <section className="flow-metrics flow-day-panel">
      <button className={`flow-metric flow-total active ${metric === "todos" ? "selected-total" : ""}`} onClick={() => setMetric("todos")}><span>Fluxo do dia</span><strong>{active.length}</strong><small>veículos em atuação hoje</small></button>
<div className="flow-metric-group"><strong>Origem do fluxo</strong>{breakdown.origins.map(metricLine)}</div>
      <div className="flow-metric-group service-group"><strong>Tipo do serviço</strong>{breakdown.services.map(metricLine)}</div>
      <div className="flow-status-strip">{statusGroups.map(group => <button key={group.id} className={`flow-metric mini ${["noShow", "immobilized"].includes(group.id) ? "danger" : ""} ${metric === group.id ? "selected" : ""}`} onClick={() => setMetric(metric === group.id ? "todos" : group.id)}><strong>{group.items.length}</strong><span>{group.label}</span></button>)}</div>
      <div className="flow-filter-stack"><strong>Filtros</strong><label className="flow-filter compact"><span>Consultor</span><select value={consultant} onChange={e => setConsultant(e.target.value)}><option value="">Todos</option>{basicConsultants.map(name => <option key={name}>{name}</option>)}</select></label><label className="flow-filter compact"><span>Técnico</span><select value={technicianFilter} onChange={e => setTechnicianFilter(e.target.value)}><option value="">Todos</option>{basicTechnicians.map(name => <option key={name}>{name}</option>)}</select></label><label className="flow-filter compact flow-plate-filter"><span>Pesquisa</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome, placa ou chassi" /></label></div>
    </section>
    {deliveries.unknown.length > 0 && <button type="button" className={styles.unknownReady} onClick={() => setMetric(metric === "readyUnknown" ? "todos" : "readyUnknown")}>{deliveries.unknown.length} pronto(s) com data não identificada · pendentes de entrega</button>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <section className="flow-board">{basicLanes.map(lane => {
      const items = sortFlowLane(visible.filter(v => v.currentLane === lane.id && !noShows.includes(v)), day);
      return <section className={`flow-lane lane-${lane.id}`} key={lane.id}><div className="flow-lane-head"><h2>{lane.label}</h2><strong>{items.length}</strong></div>
        {lane.id === "orcamento_complementar" ? <div className="budget-split">{[false, true].map(done => { const subset = items.filter(v => (v.budgetStatus === "realizado") === done); return <div className="budget-box" key={String(done)}><h3>{done ? "Orçamento realizado" : "Aguardando"}</h3>{subset.length ? subset.map(card) : <p>{!ready ? loadingMessage : done ? "Nenhum orçamento realizado" : "Sem orçamentos pendentes"}</p>}</div>; })}</div> : <div className="flow-lane-body">{items.map(card)}{!items.length && <div className="empty">{ready ? "Sem veículos nesta etapa" : loadingMessage}</div>}</div>}
        {lane.id === "preparacao_confirmada" && <div className="lane-no-show-section"><div className="lane-no-show-head"><h3>No-show</h3><strong>{visibleNoShows.length}</strong></div><div className="lane-no-show-body">{visibleNoShows.map(card)}{!visibleNoShows.length && <div className="empty">{ready ? "Nenhum no-show neste dia." : loadingMessage}</div>}</div></div>}
      </section>;
    })}</section></main>
    {selected && form && <div className={styles.overlay}><section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="basic-move-title">
      <h2 id="basic-move-title">Movimentar veículo</h2><p>{selected.clientName} · {selected.plate || "Sem placa"}</p>
      <form onSubmit={submit} className={styles.form}>
        <label>Próxima etapa<select value={form.to} onChange={e => setForm({ ...form, to: e.target.value as FlowLane })}>{basicTargets(selected).map(target => <option key={target} value={target}>{basicLanes.find(l => l.id === target)?.label}{selected.currentLane === "orcamento_complementar" ? target === "aguardando_servico" ? " · Autorizado" : " · Não autorizado" : ""}</option>)}</select></label>
        {form.from === "preparacao_confirmada" && <><label>Consultor que recebeu<select required value={form.consultant} onChange={e => setForm({ ...form, consultant: e.target.value })}><option value="">Selecionar</option>{basicConsultants.map(name => <option key={name}>{name}</option>)}</select></label><label>Tipo de lavagem<select value={form.washType} onChange={e => setForm({ ...form, washType: e.target.value as WashType })}>{Object.entries(washes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className={styles.check}><input type="checkbox" checked={form.customerWaits} onChange={e => setForm({ ...form, customerWaits: e.target.checked })} />Cliente aguarda na loja</label></>}
        {form.from === "preparacao_confirmada" && selected.roadTestRequired && <label>Teste de rodagem foi realizado?<select required value={typeof form.roadTestDone === "boolean" ? String(form.roadTestDone) : ""} onChange={e => setForm({ ...form, roadTestDone: e.target.value === "" ? undefined : e.target.value === "true" })}><option value="">Selecionar</option><option value="true">Sim</option><option value="false">Não</option></select></label>}
        {(form.from === "preparacao_confirmada" || (form.from === "orcamento_complementar" && form.to === "aguardando_servico")) && <label>Previsão de entrega<input type="datetime-local" required value={form.promised} onChange={e => setForm({ ...form, promised: e.target.value })} /></label>}
        {form.to === "em_servico" && <label>Técnico responsável<select required value={form.technician} onChange={e => setForm({ ...form, technician: e.target.value })}><option value="">Selecionar</option>{basicTechnicians.map(name => <option key={name}>{name}</option>)}</select></label>}
        {form.to === "entregue" && <><label>Entregue no prazo?<select value={String(form.onTime)} onChange={e => setForm({ ...form, onTime: e.target.value === "true" })}><option value="true">Sim</option><option value="false">Não</option></select></label><label>Possui pendência?<select value={String(form.pending)} onChange={e => setForm({ ...form, pending: e.target.value === "true" })}><option value="false">Não</option><option value="true">Sim</option></select></label><label>NPS interno<input type="number" min="0" max="10" step="1" value={form.nps} onChange={e => setForm({ ...form, nps: e.target.value })} /></label></>}
        <label>Observação<textarea required={form.from === "orcamento_complementar"} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></label>
        {modalError && <p role="alert" className={styles.error}>{modalError}</p>}
        <footer><button type="button" className="ghost-btn" disabled={saving} onClick={() => { setSelected(null); setForm(null); }}>Cancelar</button><button className="primary-btn" disabled={saving || !ready || !online}>{saving ? "Salvando..." : "Confirmar movimentação"}</button></footer>
      </form>
    </section></div>}
    {detail && <ChipDetailsModal key={detail.vehicle.id} vehicle={vehicles.find(vehicle => vehicle.id === detail.vehicle.id) ?? detail.vehicle} initialParts={detail.parts} initialBudget={detail.budget} connectionReady={ready && online} onClose={() => setDetail(null)} />}
    {walkIn && <BasicWalkInModal day={day} vehicles={dayVehicles} ready={ready && online} onClose={() => setWalkIn(false)} onCreated={() => { setWalkIn(false); setMetric("todos"); setSearch(""); setConsultant(""); setTechnicianFilter(""); }} />}
  </div>;
}
