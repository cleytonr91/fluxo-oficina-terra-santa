"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ProtectedPage } from '@/components/protected-page';
import { useAuth } from '@/context/auth-context';
import { canAccessPath } from '@/lib/access-control';
import { basicLanes, clientWhatsappUrl, localDay } from '@/lib/basic-flow';
import { receptionConsultants, preparationVehicle, receptionOrder, scheduledTime, timeValue, waitInfo } from '@/lib/reception';
import { receptionAction, receptionWalkIn, subscribeReceptionVehicles, subscribeReceptionPlans, type ReceptionAction } from '@/services/reception';
import type { Preparation } from '@/lib/preparation-planning';
import type { VehicleFlow } from '@/types/domain';
import styles from './reception.module.css';

const contactLabels:Record<string,string>={a_caminho:'A caminho',sem_resposta:'Sem resposta',reagendar:'Reagendamento solicitado'};
function stamp(value:unknown) {
  const time=timeValue(value);
  return Number.isFinite(time)?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(time):'Não informada';
}
function Client({v}:{v:VehicleFlow}) {
  const url=clientWhatsappUrl(v.phone);
  return <div className={styles.vehicleIdentity}><span className={styles.plate} aria-label={`Placa: ${v.plate||'não informada'}`}>{v.plate||'Sem placa'}</span><strong>{url?<a href={url} target="_blank" rel="noopener noreferrer" title="Abrir conversa no WhatsApp">{v.clientName} ↗ <span className={styles.wa}>WhatsApp</span></a>:v.clientName}</strong><small>{v.model||'Modelo não informado'}</small>{!url&&<small>Sem telefone válido</small>}</div>;
}

export default function ReceptionPage() {
  const [day,setDay]=useState(()=>localDay());
  return <ProtectedPage title="Recepção de serviços" subtitle="Da chegada à entrega do veículo">
    <div className={styles.dateBar}><label>Data dos veículos<input aria-label="Data dos veículos" type="date" required value={day} onChange={e=>{if(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))setDay(e.target.value);}} /></label><button type="button" onClick={()=>setDay(localDay())}>Hoje</button><span>Agendamentos e passantes da data selecionada, com o status atual.</span></div>
    <Reception key={day} day={day}/>
  </ProtectedPage>;
}
function Reception({day}:{day:string}) {
  const {user,profile}=useAuth();
  const [now,setNow]=useState(()=>Date.now());
  const today=localDay(new Date(now));
  const isToday=day===today;
  const [flows,setFlows]=useState<VehicleFlow[]>([]),[plans,setPlans]=useState<Preparation[]>([]);
  const [ready,setReady]=useState({flow:'',plans:''}),[error,setError]=useState(''),[loadError,setLoadError]=useState('');
  const [search,setSearch]=useState(''),[filter,setFilter]=useState('todos'),[busy,setBusy]=useState(false),[success,setSuccess]=useState('');
  const [modal,setModal]=useState<{kind:'arrive'|'assign'|'start'|'contact'|'walkin';v?:VehicleFlow}|null>(null);
  const [consultant,setConsultant]=useState(''),[location,setLocation]=useState('sala');
  const [outcome,setOutcome]=useState('a_caminho'),[note,setNote]=useState(''),[nextDate,setNextDate]=useState('');
  const [client,setClient]=useState(''),[phone,setPhone]=useState(''),[plate,setPlate]=useState(''),[model,setModel]=useState(''),[service,setService]=useState('');
  const dialogRef=useRef<HTMLElement>(null);
  const access=!!user&&!!profile?.active&&canAccessPath(profile.role,'/recepcao',profile.allowedPaths);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{
    if(!access)return;
    const fail=(e:Error)=>setLoadError(e.message);
    const stopFlow=subscribeReceptionVehicles(day,rows=>{setFlows(rows);setReady(s=>({...s,flow:day}));},fail);
    const stopPlans=subscribeReceptionPlans(day,rows=>{setPlans(rows);setReady(s=>({...s,plans:day}));},fail);
    return()=>{stopFlow();stopPlans();};
  },[access,day,user?.uid]);
  useEffect(()=>{
    if(!modal)return;
    const previous=document.activeElement as HTMLElement|null;
    const dialog=dialogRef.current;
    const elements=()=>Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, a[href]')||[]);
    elements()[0]?.focus();
    const handle=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!busy){event.preventDefault();setModal(null);}
      if(event.key==='Tab'){
        const list=elements(),first=list[0],last=list.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',handle);
    return()=>{document.removeEventListener('keydown',handle);previous?.focus();};
  },[modal,busy]);
  const vehicles=useMemo(()=>{
    const map=new Map(plans.filter(p=>!p.sent&&!p.receptionMaterialized).map(p=>[p.id,preparationVehicle(p)]));
    for(const v of flows)map.set(v.id,v);
    return [...map.values()].filter(v=>v.appointmentDate===day&&v.status!=='cancelado');
  },[plans,flows,day]);
  const pending=vehicles.filter(v=>v.status==='ativo'&&v.currentLane==='preparacao_confirmada'&&v.appointmentDate===day);
  const received=vehicles.filter(v=>v.currentLane!=='preparacao_confirmada');
  const waiting=pending.filter(v=>v.receptionArrivedAt&&!v.receptionStartedAt);
  const serving=pending.filter(v=>v.receptionStartedAt);
  const late=(v:VehicleFlow)=>v.status==='ativo'&&timeValue(v.promisedDeliveryAt)<now;
  const counts=receptionConsultants.map(name=>({name,total:vehicles.filter(v=>v.consultantName===name&&Number.isFinite(timeValue(v.receptionArrivedAt))&&localDay(new Date(timeValue(v.receptionArrivedAt)))===day).length,waiting:waiting.filter(v=>v.consultantName===name).length,serving:serving.filter(v=>v.consultantName===name).length}));
  const match=(v:VehicleFlow)=>`${v.clientName} ${v.plate} ${v.model} ${v.serviceLabel} ${v.consultantName}`.toLocaleLowerCase().includes(search.toLocaleLowerCase());
  const visible=pending.filter(match).filter(v=>filter==='todos'||(filter==='aguardando'&&v.receptionArrivedAt&&!v.receptionStartedAt)||(filter==='atendimento'&&v.receptionStartedAt)||(filter==='previstos'&&!v.receptionArrivedAt)).sort(receptionOrder);
  const missing=pending.filter(v=>!v.receptionArrivedAt&&scheduledTime(v)<now).sort(receptionOrder);
  const blocked=ready.flow!==day||ready.plans!==day||!!loadError;
  function open(kind:NonNullable<typeof modal>['kind'],v?:VehicleFlow) {
    if(!isToday&&kind!=='contact')return;
    setError('');setSuccess('');setConsultant(v?.consultantName&&receptionConsultants.includes(v.consultantName)?v.consultantName:'');setLocation(v?.receptionLocation||'sala');setNote('');setNextDate('');setOutcome('a_caminho');
    if(kind==='walkin'){setClient('');setPhone('');setPlate('');setModel('');setService('');}
    setModal({kind,v});
  }
  async function save(event:FormEvent) {
    event.preventDefault();if(!modal||!user||busy||blocked)return;
    setBusy(true);setError('');
    try {
      if(modal.kind==='walkin')await receptionWalkIn({client,phone,plate,model,service,consultant},user.uid,vehicles);
      else if(modal.v){const action:ReceptionAction=modal.kind==='contact'?{kind:'contact',outcome,note,nextDate}:{kind:modal.kind,consultant,location};await receptionAction(modal.v.id,action,user.uid);}
      setModal(null);setSuccess('Registro salvo com sucesso.');
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível salvar. Tente novamente.');}finally{setBusy(false);}
  }
  function rows(list:VehicleFlow[]) {
    return <div className={styles.scroll}><table><thead><tr><th>Horário</th><th>Cliente / veículo</th><th>Serviço</th><th>Consultor</th><th>Situação / local</th><th>Tempo de espera</th><th>Ação</th></tr></thead><tbody>{list.map(v=>{
      const wait=waitInfo(v,now);
      return <tr key={v.id}><td><strong>{v.appointmentTime||'—'}</strong></td><td><Client v={v}/></td><td>{v.serviceLabel||'Não informado'}</td><td>{v.consultantName||'A definir'}{isToday&&v.receptionArrivedAt&&!v.receptionStartedAt&&<button className={styles.textButton} onClick={()=>open('assign',v)}>Direcionar</button>}</td><td><span className={styles.badge}>{v.receptionStartedAt?'Em atendimento':v.receptionArrivedAt?(v.receptionLocation==='consultor'?'Encaminhado ao consultor':'Sala de espera'):'Previsto'}</span>{v.receptionContactAt&&<small>{contactLabels[v.receptionContactOutcome||'']} · {stamp(v.receptionContactAt)}</small>}</td><td>{v.receptionArrivedAt?<><strong className={`${styles.timer} ${styles[wait.tone]}`}>{wait.label}</strong><small>{v.receptionStartedAt?'Espera encerrada':wait.early?'Chegou antes do horário':`Chegou ${stamp(v.receptionArrivedAt)}`}</small></>:'—'}</td><td>{v.receptionStartedAt?<small>Aguardando recebimento no Fluxo</small>:<button disabled={blocked||busy||!isToday} onClick={()=>open(v.receptionArrivedAt?'start':'arrive',v)}>{v.receptionArrivedAt?'Iniciar atendimento':'Registrar chegada'}</button>}</td></tr>;
    })}</tbody></table>{!list.length&&<p className={styles.empty}>Nenhum cliente nesta seleção.</p>}</div>;
  }
  return <main className={styles.page}>
    <div className={styles.heading}><div><h1>Recepção de serviços</h1><p>Preparação → Recepção → Fluxo</p></div><span>{new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'medium',timeStyle:'short'}).format(now)}</span></div>
    {!isToday&&<p className={styles.hint}>Consulta de {day.split('-').reverse().join('/')}. Chegada, direcionamento, início do atendimento e passantes são registrados na data de hoje.</p>}
    {loadError&&<p className={styles.error} role="alert">Falha ao carregar: {loadError}. Atualize a página antes de registrar ações.</p>}
    {success&&<p role="status" className={styles.success}>{success}</p>}
    {blocked&&!loadError&&<p role="status">Carregando agenda e veículos…</p>}
    <div className={styles.metrics}>{[[pending.filter(v=>v.origin==='agendado').length,'Agendados na recepção'],[waiting.length,'Aguardando atendimento'],[serving.length,'Em atendimento'],[received.filter(v=>v.status==='ativo').length,'Veículos recebidos'],[received.filter(late).length,'Previsão vencida']].map(([count,label])=><article key={label}><strong>{count}</strong><span>{label}</span></article>)}</div>
    <section className={styles.panel}><h2>Distribuição por consultor</h2><div className={styles.consultants}>{counts.map(c=><article key={c.name}><strong>{c.name}</strong><span><b>{c.total}</b> direcionados no dia</span><small>{c.waiting} aguardando · {c.serving} em atendimento</small></article>)}</div><p className={styles.hint}>Contagem de clientes com chegada registrada pela recepção na data selecionada.</p></section>
    <section className={styles.panel}><div className={styles.toolbar}><div><h2>Chegadas e atendimento</h2><p>Agendados importados de Preparação · ordem por horário agendado</p></div><button disabled={blocked||busy||!isToday} onClick={()=>open('walkin')}>+ Adicionar passante</button></div><div className={styles.filters}><input aria-label="Buscar cliente ou placa" placeholder="Buscar cliente, placa, serviço ou consultor" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Filtrar situação" value={filter} onChange={e=>setFilter(e.target.value)}><option value="todos">Todos</option><option value="aguardando">Aguardando</option><option value="atendimento">Em atendimento</option><option value="previstos">Previstos</option></select></div>{rows(visible.filter(v=>v.origin==='agendado'))}<h3>Passantes <small>· ordem de chegada</small></h3>{rows(visible.filter(v=>v.origin==='passante'))}<p className={styles.hint}>Contadores não alteram a ordem. Alertas após 10 e 20 minutos, contados a partir do horário agendado ou da chegada, se posterior.</p></section>
    <section className={styles.panel}><h2>Veículos recebidos</h2><p>Status e previsão de entrega registrados no Fluxo</p><div className={styles.scroll}><table><thead><tr><th>Cliente / veículo</th><th>Consultor</th><th>Status no Fluxo</th><th>Previsão de entrega</th><th>Acompanhamento</th></tr></thead><tbody>{received.filter(match).sort((a,b)=>((timeValue(a.promisedDeliveryAt)||Infinity)-(timeValue(b.promisedDeliveryAt)||Infinity))||a.id.localeCompare(b.id)).map(v=><tr key={v.id}><td><Client v={v}/></td><td>{v.consultantName||'—'}</td><td><span className={styles.badge}>{basicLanes.find(l=>l.id===v.currentLane)?.label||v.currentLane}</span></td><td>{stamp(v.promisedDeliveryAt)}</td><td><span className={late(v)?styles.late:styles.normal}>{v.status==='entregue'?'Entregue':late(v)?'Previsão vencida':v.currentLane==='preparacao_entrega'?'Preparação de entrega':v.promisedDeliveryAt?'Dentro da previsão':'Previsão não informada'}</span></td></tr>)}</tbody></table>{!received.filter(match).length&&<p className={styles.empty}>Nenhum veículo recebido nesta seleção.</p>}</div></section>
    <section className={styles.panel}><h2>Horário vencido · sem chegada registrada</h2><p>Antecipe o contato sem alterar a regra de não comparecimento.</p>{missing.filter(match).map(v=><div key={v.id} className={styles.contact}><div><strong>{v.appointmentTime} · {v.clientName}</strong><small>{v.receptionContactAt?`${contactLabels[v.receptionContactOutcome||'']} em ${stamp(v.receptionContactAt)}`:'Nenhum contato registrado'}{v.receptionNextDate?` · Data solicitada: ${v.receptionNextDate.split('-').reverse().join('/')}`:''}</small>{v.receptionContactNote&&<small>{v.receptionContactNote}</small>}</div><button disabled={blocked||busy} onClick={()=>open('contact',v)}>Registrar contato / Reagendar</button></div>)}{!missing.filter(match).length&&<p className={styles.empty}>Nenhum contato pendente nesta seleção.</p>}</section>
    {modal&&<div className={styles.overlay}><section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="reception-dialog" className={styles.dialog}><h2 id="reception-dialog">{({arrive:'Registrar chegada',assign:'Direcionar cliente',start:'Iniciar atendimento',contact:'Registrar contato / Reagendar',walkin:'Adicionar passante'})[modal.kind]}</h2><p>{modal.v?.clientName}</p><form onSubmit={save}>
      {modal.kind==='walkin'&&<><label>Nome do cliente<input autoFocus required maxLength={150} value={client} onChange={e=>setClient(e.target.value)}/></label><label>Telefone / WhatsApp<input type="tel" maxLength={25} value={phone} onChange={e=>setPhone(e.target.value)}/></label><div className={styles.formGrid}><label>Placa<input required maxLength={8} value={plate} onChange={e=>setPlate(e.target.value.toUpperCase())}/></label><label>Modelo<input required maxLength={80} value={model} onChange={e=>setModel(e.target.value)}/></label></div><label>Serviço solicitado<input required maxLength={300} value={service} onChange={e=>setService(e.target.value)}/></label></>}
      {modal.kind==='contact'?<><label>Resultado do contato<select value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="a_caminho">Cliente a caminho</option><option value="sem_resposta">Sem resposta</option><option value="reagendar">Solicitar reagendamento</option></select></label>{outcome==='reagendar'&&<><label>Nova data solicitada<input required type="date" min={today} value={nextDate} onChange={e=>setNextDate(e.target.value)}/></label><p className={styles.hint}>Registra a solicitação. A nova agenda deve ser confirmada em Preparação; o horário original não será substituído.</p></>}<label>Observação<textarea maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>{modal.v&&clientWhatsappUrl(modal.v.phone)&&<a href={clientWhatsappUrl(modal.v.phone)} target="_blank" rel="noopener noreferrer">Abrir WhatsApp do cliente ↗</a>}</>:<><label>Consultor responsável<select required value={consultant} onChange={e=>setConsultant(e.target.value)}><option value="">Selecione o consultor</option>{counts.map(c=><option key={c.name} value={c.name}>{c.name} · {c.total} direcionados · {c.waiting} aguardando</option>)}</select></label>{modal.kind!=='walkin'&&<label>Direcionamento<select value={location} onChange={e=>setLocation(e.target.value)}><option value="sala">Sala de espera</option><option value="consultor">Encaminhado ao consultor</option></select></label>}{modal.kind==='start'&&<p>Confirme apenas quando o consultor começar a atender. O contador de espera será encerrado.</p>}</>}
      {error&&<p role="alert" className={styles.error}>{error}</p>}<div className={styles.actions}><button type="button" className={styles.secondary} disabled={busy} onClick={()=>setModal(null)}>Cancelar</button><button type="submit" disabled={busy||blocked}>{busy?'Salvando…':'Salvar'}</button></div>
    </form></section></div>}
  </main>;
}
