"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { ProtectedPage } from "@/components/protected-page";
import { useAuth } from "@/context/auth-context";
import { historicalSalesResults } from "@/lib/balcao-indicators";
import {
  createPartsCounterEntry,
  savePartsSalesGoal,
  subscribePartsCounterEntries,
  subscribePartsSalesGoals,
} from "@/services/firestore";
import type { PartsCounterEntry, PartsSalesGoal } from "@/types/domain";
import styles from "./balcao.module.css";

function localDateKey(date = new Date()) {
  return date.toLocaleDateString("en-CA");
}

function currentMonth() {
  return localDateKey().slice(0, 7);
}

function asDate(value: unknown) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "string") return new Date(value);
  if (typeof value === "object" && "toDate" in value && typeof value.toDate === "function") return value.toDate() as Date;
  return null;
}

function entryDateKey(entry: PartsCounterEntry) {
  if (entry.occurredOn) return entry.occurredOn;
  return asDate(entry.createdAt)?.toLocaleDateString("en-CA") ?? "";
}

function entryTotal(entry: PartsCounterEntry) {
  return entry.items.reduce((total, item) => total + item.quantity * item.unitPrice, 0) + (entry.freightAmount ?? 0);
}

function money(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function monthLabel(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return month;
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(year, monthNumber - 1, 1));
}

function formatDate(dateKey: string) {
  return new Intl.DateTimeFormat("pt-BR").format(new Date(`${dateKey}T12:00:00`));
}

function weekDaysInMonth(month: string, throughDate?: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  if (!year || !monthNumber) return 0;
  const lastDay = new Date(year, monthNumber, 0).getDate();
  const limit = throughDate?.startsWith(`${month}-`) ? Math.min(Number(throughDate.slice(8, 10)), lastDay) : lastDay;
  let count = 0;
  for (let day = 1; day <= limit; day += 1) {
    const weekDay = new Date(year, monthNumber - 1, day).getDay();
    if (weekDay !== 0 && weekDay !== 6) count += 1;
  }
  return count;
}

export default function BalcaoPage() {
  const { profile, user } = useAuth();
  const operator = (profile?.name ?? user?.email ?? "OPERADOR").toUpperCase();
  const today = localDateKey();
  const [entries, setEntries] = useState<PartsCounterEntry[]>([]);
  const [goals, setGoals] = useState<PartsSalesGoal[]>([]);
  const [month, setMonth] = useState(currentMonth);
  const [saleDate, setSaleDate] = useState(today);
  const [saleAmount, setSaleAmount] = useState(0);
  const [saleNote, setSaleNote] = useState("");
  const [goalAmount, setGoalAmount] = useState(0);
  const [businessDays, setBusinessDays] = useState(0);
  const [goalDraftMonth, setGoalDraftMonth] = useState("");
  const [savingSale, setSavingSale] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => subscribePartsCounterEntries(setEntries, (currentError) => setError(currentError.message)), []);
  useEffect(() => subscribePartsSalesGoals(setGoals, (currentError) => setError(currentError.message)), []);

  const selectedGoal = goals.find((item) => item.month === month);
  const visibleGoalAmount = goalDraftMonth === month ? goalAmount : (selectedGoal?.targetAmount ?? 0);
  const visibleBusinessDays = goalDraftMonth === month ? businessDays : (selectedGoal?.businessDays ?? weekDaysInMonth(month));
  const monthSales = useMemo(() => entries.filter((entry) => entry.entryType === "venda" && entryDateKey(entry).slice(0, 7) === month), [entries, month]);
  const detailedTotal = monthSales.reduce((total, entry) => total + entryTotal(entry), 0);
  const realized = historicalSalesResults[month] ?? detailedTotal;
  const isCurrentMonth = month === today.slice(0, 7);
  const isPastMonth = month < today.slice(0, 7);
  const elapsedBusinessDays = isCurrentMonth ? weekDaysInMonth(month, today) : isPastMonth ? visibleBusinessDays : 0;
  const projection = isPastMonth ? realized : elapsedBusinessDays > 0 ? (realized / elapsedBusinessDays) * visibleBusinessDays : 0;
  const dailyGoal = visibleBusinessDays > 0 ? visibleGoalAmount / visibleBusinessDays : 0;
  const averagePerBusinessDay = elapsedBusinessDays > 0 ? realized / elapsedBusinessDays : 0;
  const goalProgress = visibleGoalAmount > 0 ? (realized / visibleGoalAmount) * 100 : 0;
  const projectedProgress = visibleGoalAmount > 0 ? (projection / visibleGoalAmount) * 100 : 0;
  const differenceToGoal = projection - visibleGoalAmount;
  const chartMaximum = Math.max(1, visibleGoalAmount, projection, realized);

  const dailySales = useMemo(() => {
    const totals = new Map<string, { total: number; count: number }>();
    monthSales.forEach((entry) => {
      const date = entryDateKey(entry);
      const current = totals.get(date) ?? { total: 0, count: 0 };
      totals.set(date, { total: current.total + entryTotal(entry), count: current.count + 1 });
    });
    return [...totals.entries()].map(([date, values]) => ({ date, ...values })).sort((a, b) => b.date.localeCompare(a.date));
  }, [monthSales]);

  function beginGoalDraft() {
    if (goalDraftMonth === month) return;
    setGoalDraftMonth(month);
    setGoalAmount(selectedGoal?.targetAmount ?? 0);
    setBusinessDays(selectedGoal?.businessDays ?? weekDaysInMonth(month));
  }

  async function submitGoal(event: FormEvent) {
    event.preventDefault();
    const target = goalDraftMonth === month ? goalAmount : (selectedGoal?.targetAmount ?? 0);
    const days = goalDraftMonth === month ? businessDays : (selectedGoal?.businessDays ?? weekDaysInMonth(month));
    if (target <= 0 || days < 1) {
      setError("INFORME UMA META E A QUANTIDADE DE DIAS ÚTEIS.");
      return;
    }
    setSavingGoal(true);
    setError("");
    setMessage("");
    try {
      await savePartsSalesGoal({ month, targetAmount: target, businessDays: days, updatedBy: operator });
      setMessage("META MENSAL SALVA.");
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : "NÃO FOI POSSÍVEL SALVAR A META.");
    } finally {
      setSavingGoal(false);
    }
  }

  async function submitSale(event: FormEvent) {
    event.preventDefault();
    if (!saleDate || saleAmount <= 0) {
      setError("INFORME A DATA E O VALOR DA VENDA.");
      return;
    }
    setSavingSale(true);
    setError("");
    setMessage("");
    try {
      await createPartsCounterEntry({
        entry: {
          entryType: "venda",
          occurredOn: saleDate,
          clientName: "VENDA DIÁRIA",
          customerType: "PJ",
          sellerName: "BALCÃO",
          freightAmount: 0,
          notes: saleNote,
          items: [{ id: `daily-${Date.now()}`, partReference: "VENDA-DIA", partDescription: "LANÇAMENTO DIÁRIO DE VENDAS", quantity: 1, unitPrice: saleAmount, availableInStock: true, orderStatus: "disponivel" }],
        },
        actionBy: operator,
      });
      setMonth(saleDate.slice(0, 7));
      setSaleAmount(0);
      setSaleNote("");
      setMessage("VENDA DIÁRIA LANÇADA.");
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : "NÃO FOI POSSÍVEL LANÇAR A VENDA.");
    } finally {
      setSavingSale(false);
    }
  }

  return (
    <ProtectedPage title="Balcão de Peças" subtitle="Metas, vendas diárias e projeção mensal.">
      <main className={styles.page}>
        <section className={styles.hero}>
          <div><span className={styles.eyebrow}>ACOMPANHAMENTO COMERCIAL</span><h1>Vendas do Balcão</h1><p>Uma visão simples para registrar o resultado do dia e acompanhar o fechamento do mês.</p></div>
          <label className={styles.monthPicker}><span>Mês analisado</span><input type="month" value={month} onChange={(event) => { setMonth(event.target.value); setGoalDraftMonth(""); }} /></label>
        </section>
        {error && <div className={styles.error}>{error}</div>}
        {message && <div className={styles.success}>{message}</div>}

        <section className={styles.actionsGrid}>
          <form className={styles.formCard} onSubmit={submitSale}>
            <div className={styles.cardTitle}><span>01</span><div><small>LANÇAMENTO</small><h2>Venda do dia</h2></div></div>
            <div className={styles.formFields}>
              <label><span>Data da venda</span><input required type="date" max={today} value={saleDate} onChange={(event) => setSaleDate(event.target.value)} /></label>
              <label><span>Valor total</span><input required type="number" min="0.01" step="0.01" value={saleAmount || ""} onChange={(event) => setSaleAmount(Number(event.target.value))} placeholder="R$ 0,00" /></label>
              <label className={styles.wideField}><span>Observação (opcional)</span><input value={saleNote} onChange={(event) => setSaleNote(event.target.value.toUpperCase())} placeholder="INFORMAÇÃO COMPLEMENTAR" /></label>
            </div>
            <button className={styles.primaryButton} disabled={savingSale}>{savingSale ? "Salvando..." : "Lançar venda"}</button>
          </form>

          <form className={styles.formCard} onSubmit={submitGoal} onFocus={beginGoalDraft}>
            <div className={styles.cardTitle}><span>02</span><div><small>PLANEJAMENTO</small><h2>Meta mensal</h2></div></div>
            <div className={styles.formFields}>
              <label><span>Mês</span><input type="month" value={month} onChange={(event) => { setMonth(event.target.value); setGoalDraftMonth(""); }} /></label>
              <label><span>Meta de vendas</span><input required type="number" min="0.01" step="0.01" value={visibleGoalAmount || ""} onChange={(event) => { beginGoalDraft(); setGoalAmount(Number(event.target.value)); }} placeholder="R$ 0,00" /></label>
              <label><span>Dias úteis</span><input required type="number" min="1" max="31" value={visibleBusinessDays || ""} onChange={(event) => { beginGoalDraft(); setBusinessDays(Number(event.target.value)); }} /></label>
              <div className={styles.dailyGoal}><span>Meta diária</span><strong>{money(dailyGoal)}</strong></div>
            </div>
            <button className={styles.secondaryButton} disabled={savingGoal}>{savingGoal ? "Salvando..." : "Salvar meta"}</button>
          </form>
        </section>

        <section className={styles.summarySection}>
          <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>PROJEÇÃO DO MÊS</span><h2>{monthLabel(month)}</h2></div><small>{elapsedBusinessDays} de {visibleBusinessDays} dias úteis considerados</small></div>
          <div className={styles.kpiGrid}>
            <article><span>Meta mensal</span><strong>{money(visibleGoalAmount)}</strong><small>{money(dailyGoal)} por dia útil</small></article>
            <article><span>Vendas realizadas</span><strong>{money(realized)}</strong><small>{goalProgress.toFixed(1).replace(".", ",")}% da meta</small></article>
            <article className={styles.projectionCard}><span>Projeção de fechamento</span><strong>{money(projection)}</strong><small>{projectedProgress.toFixed(1).replace(".", ",")}% da meta projetada</small></article>
            <article className={differenceToGoal >= 0 ? styles.positiveCard : styles.attentionCard}><span>{differenceToGoal >= 0 ? "Acima da meta" : "Falta projetada"}</span><strong>{money(Math.abs(differenceToGoal))}</strong><small>Média atual: {money(averagePerBusinessDay)}/dia</small></article>
          </div>
          <div className={styles.projectionPanel}>
            <div className={styles.projectionHeader}><div><span>Realizado</span><strong>{money(realized)}</strong></div><div><span>Projeção</span><strong>{money(projection)}</strong></div><div><span>Meta</span><strong>{money(visibleGoalAmount)}</strong></div></div>
            <div className={styles.track}><i className={styles.goalMarker} style={{ left: `${Math.min(100, visibleGoalAmount / chartMaximum * 100)}%` }} /><span className={styles.projectedBar} style={{ width: `${Math.min(100, projection / chartMaximum * 100)}%` }} /><span className={styles.realizedBar} style={{ width: `${Math.min(100, realized / chartMaximum * 100)}%` }} /></div>
            <div className={styles.trackLegend}><span><i className={styles.realizedDot} />Realizado</span><span><i className={styles.projectedDot} />Projeção</span><span><i className={styles.goalDot} />Meta</span></div>
          </div>
        </section>

        <section className={styles.historyCard}>
          <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>HISTÓRICO DO MÊS</span><h2>Vendas por dia</h2></div><strong>{dailySales.length} dias com lançamento</strong></div>
          {dailySales.length ? <div className={styles.dailyList}>{dailySales.map((item) => <div key={item.date}><span>{formatDate(item.date)}</span><small>{item.count} lançamento{item.count === 1 ? "" : "s"}</small><strong>{money(item.total)}</strong></div>)}</div> : <p className={styles.empty}>Nenhuma venda lançada neste mês.</p>}
          {historicalSalesResults[month] !== undefined && <p className={styles.consolidatedNote}>O total realizado deste mês utiliza o resultado histórico consolidado de {money(historicalSalesResults[month])}. Os lançamentos detalhados permanecem listados separadamente.</p>}
        </section>
      </main>
    </ProtectedPage>
  );
}
