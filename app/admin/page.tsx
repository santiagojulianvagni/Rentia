'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { xlsxFile } from '../../lib/xlsx-file';
import { emailName } from '../../lib/email/names';
import { date } from './format';
import { RefundsSection, type BillingData } from './refunds';
import { LogSection, realProblems, StatusSection, type StatusData } from './status';
import { StoreDetail } from './store-detail';
import { PaymentsSection, SummarySection, type SummaryData } from './summary';

// Panel interno de Rentia: tiendas, planes sin cargo y lugares de equipo. La API solo responde a los dueños.
type Row={user_id:string;email:string;owner_name:string|null;store_name:string|null;created_at:string;plan_id:string|null;status:string|null;provider:string|null;trial_ends_at:string|null;current_period_end:string|null;cancel_at_period_end:boolean;has_charge:boolean;is_test:boolean;organization_id:string|null;channels:string|null;team_limit:number|null};
type Filter='all'|'trial'|'ended'|'paying'|'canceled'|'complimentary'|'free'|'problem';
type Tab='resumen'|'tiendas'|'cobros'|'devoluciones'|'estado'|'cambios'|'mails';
type Tone='teal'|'green'|'amber'|'red'|'gray';

const PLAN_NAMES:Record<string,string>={free:'Gratis',starter:'Starter',growth:'Growth',pro:'Pro',scale:'Scale',enterprise:'Enterprise'};
const GRANTABLE=['starter','growth','pro','scale','enterprise'] as const;
const CHANNELS:Record<string,[string,string]>={tiendanube:['Tiendanube','#4f8cff'],mercadolibre:['Mercado Libre','#ffd23f'],mercadolibre_ads:['Mercado Ads','#ffd23f'],meta:['Meta Ads','#ff6fae'],mercadopago:['Mercado Pago','#5fb7ff'],shopify:['Shopify','#95bf47'],google_ads:['Google Ads','#fbbc04'],tiktok:['TikTok Ads','#25f4ee']};
const TEST_EMAILS=[['welcome','Bienvenida'],['trial_ending','Prueba por terminar'],['trial_ended','Prueba terminada'],['subscription_active','Plan activado'],['payment_failed','Cobro rechazado'],['subscription_canceled','Baja confirmada'],['plan_expired','Pasó a Gratis'],['price_increase','Aumento por dólar'],['weekly_summary','Resumen semanal'],['customer_data_request','Pedido de datos'],['withdrawal','Arrepentimiento recibido'],['withdrawal_resolved','Arrepentimiento resuelto'],['refund_done','Devolución hecha'],['billing_invoice','Factura del plan']] as const;

const TABS:[Tab,string][]=[['resumen','Resumen'],['tiendas','Tiendas'],['cobros','Cobros'],['devoluciones','Devoluciones'],['estado','Estado'],['cambios','Cambios'],['mails','Mails']];
const DAY=24*60*60*1000;
const planName=(id:string|null)=>PLAN_NAMES[id||'free']||(id||'free');
const daysUntil=(iso:string|null)=>iso?Math.ceil((new Date(iso).getTime()-Date.now())/DAY):null;
function ago(iso:string) {
  const days=Math.floor((Date.now()-new Date(iso).getTime())/DAY);
  if (days<1) return 'hoy';
  if (days===1) return 'ayer';
  if (days<14) return `hace ${days} días`;
  if (days<60) return `hace ${Math.round(days/7)} semanas`;
  return `hace ${Math.round(days/30)} meses`;
}

function kind(row:Row):Filter {
  if (row.provider==='complimentary') return 'complimentary';
  if (row.status==='trialing') { const left=daysUntil(row.trial_ends_at); return left!==null&&left<=0?'ended':'trial'; }
  if (row.status==='active') return row.cancel_at_period_end?'canceled':'paying';
  if (row.status==='past_due') return 'problem';
  return 'free';
}

// Una sola etiqueta que resume en qué está la tienda.
function situation(row:Row):{label:string;detail:string;tone:Tone} {
  const plan=planName(row.plan_id);
  switch (kind(row)) {
    case 'complimentary': return {label:`${plan} · sin cargo`,detail:'No paga y no vence',tone:'teal'};
    case 'trial': {
      const left=daysUntil(row.trial_ends_at);
      if (left===null) return {label:'Prueba gratis',detail:'Sin fecha de fin',tone:'amber'};
      return {label:`Prueba gratis · ${left===1?'vence mañana':`vence en ${left} días`}`,detail:`Hasta el ${date(row.trial_ends_at)}`,tone:left<=3?'amber':'gray'};
    }
    case 'ended': return {label:'Prueba vencida',detail:`Terminó el ${date(row.trial_ends_at)} y no eligió un plan`,tone:'gray'};
    case 'canceled': return {label:`${plan} · se dio de baja`,detail:row.current_period_end?`Tiene acceso hasta el ${date(row.current_period_end)}`:'Tiene acceso hasta el final del período pagado',tone:'amber'};
    case 'paying': return {label:`${plan} · pagando`,detail:row.current_period_end?`Se renueva el ${date(row.current_period_end)}`:'Suscripción activa',tone:'green'};
    case 'problem': return {label:`${plan} · cobro rechazado`,detail:`${row.provider==='shopify'?'Shopify':'Mercado Pago'} no pudo cobrar`,tone:'red'};
    default: return {label:row.status==='canceled'?'Canceló · Gratis':'Gratis',detail:row.status==='canceled'?'Dio de baja su plan':'Sin plan pago',tone:'gray'};
  }
}

const FILTERS:[Filter,string][]=[['all','Todas'],['trial','En prueba'],['paying','Pagando'],['canceled','Se dieron de baja'],['complimentary','Sin cargo'],['free','Gratis'],['ended','Prueba vencida'],['problem','Cobro rechazado']];

// La lista tal como se ve (con la búsqueda y el filtro puestos).
function downloadStores(rows:Row[]) {
  const when=(iso:string|null)=>iso?new Date(iso):null;
  const file=xlsxFile('Tiendas',['Tienda','Dueño','Email','Situación','Plan','Alta','Fin de la prueba','Vence o se renueva','Le cobra','Canales','Cuenta de prueba'],rows.map(row=>[
    row.store_name,row.owner_name,row.email,situation(row).label,planName(row.plan_id),when(row.created_at),when(row.trial_ends_at),when(row.current_period_end),
    row.has_charge?(row.provider==='shopify'?'Shopify':'Mercado Pago'):null,(row.channels||'').split(',').filter(Boolean).map(id=>CHANNELS[id]?.[0]||id).join(', '),row.is_test?'Sí':'No',
  ]));
  const url=URL.createObjectURL(new Blob([file],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const link=document.createElement('a');link.href=url;link.download=`rentia-tiendas-${new Intl.DateTimeFormat('en-CA').format(new Date())}.xlsx`;
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

const css=`
.own{min-height:100vh;background:#07111c;color:#e8f0f6;font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:36px 16px 60px}
.own *{box-sizing:border-box}
.own-box{max-width:1100px;margin:0 auto}
.own h1{margin:0;font-size:28px;letter-spacing:-.02em}
.own-sub{margin:4px 0 24px;color:#9bb0c3}
.own-stats{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:24px}
.own-stat{padding:16px 18px;border:1px solid #1b3346;border-radius:16px;background:#0b1826}
.own-stat b{display:block;font-size:30px;line-height:1.1;letter-spacing:-.02em}
.own-stat span{color:#9bb0c3;font-size:13px}
.own-stat i{display:inline-block;width:8px;height:8px;border-radius:99px;margin-right:7px}
.own-stats.three{grid-template-columns:repeat(3,1fr);margin-bottom:12px}
.own-stats.three .own-stat b{margin:4px 0 2px}
.own-stat small{display:block;color:#8ea6b8;font-size:12px}
.own-bar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.own-input{padding:10px 12px;border-radius:10px;border:1px solid #294357;background:#08131f;color:#f4f8fb;font:inherit}
.own-input:focus{outline:2px solid #21d4c2;outline-offset:1px}
.own-search{flex:1 1 280px;max-width:380px}
.own-chips{display:flex;gap:6px;flex-wrap:wrap}
.own-chip{padding:7px 12px;border-radius:99px;border:1px solid #294357;background:transparent;color:#c4d3df;font:inherit;font-size:13px;cursor:pointer}
.own-chip:hover{border-color:#3d5d75}
.own-chip.on{background:#e8f0f6;color:#07111c;border-color:#e8f0f6;font-weight:600}
.own-chip small{opacity:.65;margin-left:5px}
.own-table{border:1px solid #1b3346;border-radius:16px;overflow:hidden;background:#0a1622}
.own-row{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1.6fr) minmax(0,.9fr) auto;gap:16px;align-items:center;padding:14px 18px;border-top:1px solid #1b3346}
.own-row.head{border-top:0;padding:10px 18px;color:#8ea6b8;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;background:#0b1826}
.own-row:not(.head){cursor:pointer}
.own-row:not(.head):hover{background:#0e1d2c}
.own-store b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.own-store small{display:block;color:#8ea6b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.own-tag{display:inline-flex;align-items:center;gap:7px;padding:4px 10px;border-radius:99px;font-size:13px;font-weight:600;white-space:nowrap}
.own-tag::before{content:"";width:7px;height:7px;border-radius:99px;background:currentColor}
.own-tag.teal{background:#0f3532;color:#5fe8d9}.own-tag.green{background:#103222;color:#5be08f}.own-tag.amber{background:#3a2e0c;color:#ffd23f}.own-tag.red{background:#3a1616;color:#ff8f80}.own-tag.gray{background:#15222f;color:#a9bccb}
.own-sit small{display:block;color:#8ea6b8;font-size:12px;margin-top:3px;padding-left:4px}
.own-when{color:#c4d3df;font-size:14px}
.own-btn{padding:8px 14px;border-radius:10px;border:1px solid #294357;background:#0f2232;color:#e8f0f6;cursor:pointer;font:inherit;font-size:13px;font-weight:600}
.own-btn:hover:not(:disabled){border-color:#3d5d75;background:#132a3d}
.own-btn:disabled{opacity:.55;cursor:default}
.own-btn.primary{background:#21d4c2;color:#031513;border-color:#21d4c2}
.own-btn.primary:hover:not(:disabled){background:#3ce0cf}
.own-btn.danger{color:#ff9d90;border-color:#5a2a2a;background:transparent}
.own-empty{padding:28px 18px;color:#9bb0c3;text-align:center}
.own-alert{margin:0 0 14px;padding:12px 14px;border-radius:12px;background:#3a1616;color:#ffc2b8}
.own-alert.ok{background:#0f3532;color:#9ff3e9}
.own-tabs{display:flex;gap:4px;margin:0 0 22px;border-bottom:1px solid #1b3346;overflow:auto hidden}
.own-tab{padding:10px 16px;border:0;border-bottom:2px solid transparent;background:transparent;color:#9bb0c3;font:inherit;font-weight:600;white-space:nowrap;cursor:pointer}
.own-tab:hover{color:#e8f0f6}
.own-tab.on{color:#e8f0f6;border-bottom-color:#21d4c2}
.own-tab i{margin-left:7px;padding:1px 7px;border-radius:99px;background:#ff8f80;color:#2a0d0d;font-style:normal;font-size:12px}
.own-todo{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:0 0 20px;padding:13px 18px;border:1px solid #5a4a1a;border-radius:16px;background:#17170f;color:#ffd23f}
.own-todo.red{border-color:#5a2a2a;background:#1d1012;color:#ff9d90}
.own-row.own-line{grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) auto}
.own-row.own-pay{cursor:pointer}
.own-row.own-pay:hover{background:#0e1d2c}
.own-scroll{overflow-x:auto}
.own-months{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.own-months th,.own-months td{padding:11px 18px;text-align:right;white-space:nowrap;font-weight:400}
.own-months th:first-child{text-align:left}
.own-months thead th{color:#8ea6b8;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;background:#0b1826}
.own-months tbody tr{border-top:1px solid #1b3346}
.own-list{margin:0;padding:0;list-style:none}
.own-list li{display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center;padding:7px 0;font-size:14px}
.own-list.mails li{grid-template-columns:1fr auto}
.own-list li+li{border-top:1px solid #15283a}
.own-list em{font-style:normal}
.own-kvRow{display:contents}
.own-row.own-issue{grid-template-columns:minmax(0,1.1fr) minmax(0,1.6fr) auto}
.own-sit .own-code{color:#7d93a5;font-family:ui-monospace,Consolas,monospace;font-size:11px;overflow-wrap:anywhere}
.own-row.own-error,.own-row.own-log{grid-template-columns:minmax(0,1fr) 170px}
.own-row.own-error,.own-row.own-log.still{cursor:default}
.own-row.own-error:hover,.own-row.own-log.still:hover{background:transparent}
.own-error .own-when,.own-log .own-when{text-align:right}
.own-error .own-when small,.own-log .own-when small{display:block;color:#8ea6b8;font-size:12px}
.own-store b.own-wrap{white-space:normal;overflow-wrap:anywhere;font-weight:600}
.own-error .own-store small{white-space:normal;overflow-wrap:anywhere}
.own-headRow{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:10px}
.own-headRow .own-h2{margin:0}
.own-meter{height:10px;margin:14px 0 4px;border-radius:99px;background:#16293a;overflow:hidden}
.own-meter i{display:block;height:100%;min-width:3px;border-radius:99px;background:#21d4c2}
.own-meter i.amber{background:#ffd23f}
.own-meter i.red{background:#ff8f80}
.own-stat .own-list{margin-top:10px}
.own-list.spend li b{display:inline;font-size:14px;letter-spacing:0;min-width:74px;text-align:right}
.own-list.spend li span{font-size:14px;color:inherit}
.own-list.spend li .own-muted{color:#8ea6b8;font-size:13px}
.own-export{margin-left:auto}
.own-muted{color:#8ea6b8;font-size:13px}
.own-warnText{color:#ffd23f}
.own-note{display:block;width:100%;margin-bottom:10px;resize:vertical;font-size:14px}
.own-hidden{margin:12px 4px 0;color:#9bb0c3;font-size:13px}
.own-link{padding:0;border:0;background:transparent;color:#7fe9dd;font:inherit;text-decoration:underline;cursor:pointer}
.own-test{margin-left:8px;padding:2px 8px;border-radius:99px;background:#15222f;color:#a9bccb;font-size:11px;font-weight:600;vertical-align:1px}
.own-h2{font-size:15px;margin:0 0 10px;color:#c4d3df}
.own-tools{margin-top:32px}
.own-row.own-refund,.own-row.own-past{cursor:default}
.own-row.own-refund:hover,.own-row.own-past:hover{background:transparent}
.own-row.own-refund{grid-template-columns:minmax(0,1.3fr) minmax(0,1.5fr) 215px}
.own-row.own-refund .own-inline{flex-direction:column;align-items:stretch}
.own-row.own-past{grid-template-columns:minmax(0,1.8fr) minmax(0,1fr) 110px 200px}
.own-past .own-when small{display:block;color:#8ea6b8;font-size:12px}
.own-past .own-tag{justify-self:end}
.own-bill{grid-column:1/-1;display:flex;gap:8px 14px;align-items:center;flex-wrap:wrap;padding-top:10px;border-top:1px dashed #1b3346;color:#9bb0c3;font-size:13px}
.own-headRow .own-chip{flex:none}
.own-bill p{margin:0;flex:1 1 260px;overflow-wrap:anywhere}
.own-bill input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.own-bill .own-inline{gap:10px}
.own-todo small{display:block;margin-top:3px;color:#9bb0c3;font-weight:400;overflow-wrap:anywhere}
.own-amount{white-space:nowrap;text-align:right}
.own-card{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:16px 18px;border:1px solid #1b3346;border-radius:16px;background:#0b1826}
.own-card p{margin:0 0 4px;flex:1 1 100%;color:#9bb0c3;font-size:13px}
.own-shade{position:fixed;inset:0;background:rgba(2,8,14,.6);z-index:20;animation:adFade .15s ease}
.own-drawer{position:fixed;top:0;right:0;bottom:0;width:min(440px,100vw);background:#0b1826;border-left:1px solid #1b3346;z-index:21;overflow-y:auto;padding:24px 24px 40px;animation:adSlide .2s ease;box-shadow:-20px 0 60px rgba(0,0,0,.4)}
.own-dHead{display:flex;gap:12px;align-items:flex-start;margin-bottom:18px}
.own-dHead h2{margin:0;font-size:22px;letter-spacing:-.01em}
.own-dHead p{margin:2px 0 0;color:#9bb0c3;font-size:14px;word-break:break-all}
.own-dHead a{color:#7fe9dd}
.own-x{margin-left:auto;flex:none;width:34px;height:34px;border-radius:10px;border:1px solid #294357;background:transparent;color:#c4d3df;font-size:18px;cursor:pointer}
.own-sec{padding:18px 0;border-top:1px solid #1b3346}
.own-sec h3{margin:0 0 10px;font-size:12px;color:#8ea6b8;text-transform:uppercase;letter-spacing:.07em}
.own-sec p{margin:0 0 12px;color:#c4d3df;font-size:14px}
.own-sec p.note{color:#9bb0c3;font-size:13px}
.own-sec p.warn{padding:10px 12px;border-radius:10px;background:#3a2e0c;color:#ffe08a;font-size:13px}
.own-kv{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;font-size:14px}
.own-kv dt{color:#8ea6b8}.own-kv dd{margin:0}
.own-ch{display:inline-flex;align-items:center;gap:6px;margin:0 10px 4px 0}
.own-ch i{width:8px;height:8px;border-radius:99px}
.own-inline{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
@keyframes adFade{from{opacity:0}}
@keyframes adSlide{from{transform:translateX(30px);opacity:0}}
@media (max-width:760px){
  .own-stats{grid-template-columns:repeat(2,1fr)}
  .own-stats.three{grid-template-columns:1fr}
  .own-row{grid-template-columns:minmax(0,1fr) auto;gap:8px 12px}
  .own-row.own-line{grid-template-columns:minmax(0,1fr) auto}
  .own-line .own-when{display:block;grid-column:1/-1;order:3}
  .own-row.own-issue{grid-template-columns:minmax(0,1fr) auto}
  .own-row.own-error,.own-row.own-log{grid-template-columns:minmax(0,1fr)}
  .own-error .own-when,.own-log .own-when{display:block;text-align:left}
  .own-error .own-when small,.own-log .own-when small{display:inline;margin-left:8px}
  .own-months th,.own-months td{padding:10px 7px;font-size:13px}
  .own-months thead th{font-size:10px;letter-spacing:0}
  .own-months tr>:first-child{padding-left:14px}
  .own-months tr>:last-child{padding-right:14px}
  .own-row.head{display:none}
  .own-sit{grid-column:1/-1;order:3}
  .own-when{display:none}
  .own-row.own-refund{grid-template-columns:minmax(0,1fr)}
  .own-row.own-refund .own-sit{grid-column:auto;order:0}
  .own-row.own-past{grid-template-columns:minmax(0,1fr) auto}
  .own-past .own-when{display:block}
}
`;

export default function AdminPage() {
  const [rows,setRows]=useState<Row[]|null>(null);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<Filter>('all');
  const [error,setError]=useState('');
  const [forbidden,setForbidden]=useState(false);
  const [busy,setBusy]=useState(false);
  const [openId,setOpenId]=useState<string|null>(null);
  const [grantPlan,setGrantPlan]=useState('enterprise');
  const [seatDraft,setSeatDraft]=useState('');
  const [saved,setSaved]=useState('');
  const [memberCap,setMemberCap]=useState(5);
  const [testKind,setTestKind]=useState('trial_ending');
  const [testState,setTestState]=useState('');
  const [tab,setTab]=useState<Tab>('resumen');
  const [summary,setSummary]=useState<SummaryData|null>(null);
  const [summaryFailed,setSummaryFailed]=useState(false);
  const [status,setStatus]=useState<StatusData|null>(null);
  const [statusFailed,setStatusFailed]=useState(false);
  const [trialDays,setTrialDays]=useState('14');
  const [billing,setBilling]=useState<BillingData|null>(null);
  const [showTests,setShowTests]=useState(false);
  // Los números de arriba son de todas las tiendas, aunque haya una búsqueda.
  const [everyone,setEveryone]=useState<Row[]|null>(null);

  const load=useCallback(async(q:string)=>{
    const response=await fetch(`/api/admin/accounts?q=${encodeURIComponent(q)}`,{cache:'no-store'});
    if (response.status===403) { setForbidden(true); setRows([]); return; }
    const data=await response.json().catch(()=>({})) as {accounts?:Row[];clerkMemberCap?:number};
    setRows(data.accounts||[]);
    if (!q) setEveryone(data.accounts||[]);
    if (data.clerkMemberCap) setMemberCap(data.clerkMemberCap);
  },[]);
  useEffect(()=>{ const timer=window.setTimeout(()=>void load(query),300); return ()=>window.clearTimeout(timer); },[query,load]);

  const loadBilling=useCallback(async()=>{
    const response=await fetch('/api/admin/billing',{cache:'no-store'});
    if (!response.ok) { if (response.status!==403) setBilling({refunds:[],withdrawals:[],history:[]}); return; }
    const data=await response.json().catch(()=>({})) as Partial<BillingData>;
    setBilling({refunds:data.refunds||[],withdrawals:data.withdrawals||[],history:data.history||[]});
  },[]);
  useEffect(()=>{ const timer=window.setTimeout(()=>void loadBilling(),0); return ()=>window.clearTimeout(timer); },[loadBilling]);

  const loadSummary=useCallback(async()=>{
    const response=await fetch('/api/admin/summary',{cache:'no-store'}).catch(()=>null);
    if (!response?.ok) { setSummaryFailed(true); return; }
    setSummary(await response.json() as SummaryData);setSummaryFailed(false);
  },[]);
  useEffect(()=>{ const timer=window.setTimeout(()=>void loadSummary(),0); return ()=>window.clearTimeout(timer); },[loadSummary]);

  const loadStatus=useCallback(async()=>{
    const response=await fetch('/api/admin/status',{cache:'no-store'}).catch(()=>null);
    if (!response?.ok) { setStatusFailed(true); return; }
    setStatus(await response.json() as StatusData);setStatusFailed(false);
  },[]);
  useEffect(()=>{ const timer=window.setTimeout(()=>void loadStatus(),0); return ()=>window.clearTimeout(timer); },[loadStatus]);

  // El mail interno lleva a /admin#devoluciones.
  useEffect(()=>{
    const read=()=>{ const hash=window.location.hash.slice(1); setTab(TABS.find(([id])=>id===hash)?.[0]??'resumen'); };
    const timer=window.setTimeout(read,0);
    window.addEventListener('hashchange',read);
    return ()=>{ window.clearTimeout(timer); window.removeEventListener('hashchange',read); };
  },[]);
  function goTo(next:Tab) { setTab(next);window.history.replaceState(null,'',next==='resumen'?'/admin':`/admin#${next}`); }

  // Buscando, las cuentas de prueba también aparecen.
  const listed=useMemo(()=>(rows||[]).filter(row=>showTests||query.trim()!==''||!row.is_test),[rows,showTests,query]);
  const hiddenTests=(rows||[]).length-listed.length;
  const totals=useMemo(()=>{
    const real=(everyone||[]).filter(row=>!row.is_test);
    const of=(wanted:Filter)=>real.filter(row=>kind(row)===wanted).length;
    return {all:real.length,trial:of('trial'),paying:of('paying'),canceled:of('canceled'),complimentary:of('complimentary')};
  },[everyone]);
  const counts=useMemo(()=>{
    const result:Record<Filter,number>={all:0,trial:0,ended:0,paying:0,canceled:0,complimentary:0,free:0,problem:0};
    for (const row of listed) { result.all++; result[kind(row)]++; }
    return result;
  },[listed]);
  const visible=useMemo(()=>listed.filter(row=>filter==='all'||kind(row)===filter),[listed,filter]);
  // Desde el resumen o los cobros se abre una tienda que puede no estar en la búsqueda.
  const open=(rows?.find(row=>row.user_id===openId)??everyone?.find(row=>row.user_id===openId))||null;

  function openStore(row:Row) {
    setOpenId(row.user_id);setSaved('');setError('');
    setGrantPlan(row.plan_id&&row.plan_id!=='free'?row.plan_id:'enterprise');
    setSeatDraft(row.team_limit===null?'':String(row.team_limit));setTrialDays('14');
  }
  function openById(userId:string) { const row=everyone?.find(item=>item.user_id===userId); if (row) openStore(row); }
  // Después de un cambio: la lista, los números y el resumen.
  function refresh() { void load(query); if (query) void load(''); void loadSummary(); void loadStatus(); }
  useEffect(()=>{
    if (!openId) return;
    const onKey=(event:KeyboardEvent)=>{ if (event.key==='Escape') setOpenId(null); };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[openId]);

  async function post(body:Record<string,unknown>) {
    setBusy(true);setError('');setSaved('');
    const response=await fetch('/api/admin/accounts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    setBusy(false);
    const data=await response.json().catch(()=>({})) as {error?:string;canceled?:boolean;trialEndsAt?:string};
    return {ok:response.ok,...data};
  }

  async function grant(row:Row) {
    const charged=row.has_charge?` Se cancela ahora mismo su cobro en ${row.provider==='shopify'?'Shopify':'Mercado Pago'}. Lo que ya pagó no se devuelve solo.`:'';
    if (!window.confirm(`¿Darle ${planName(grantPlan)} sin cargo a ${row.store_name||row.email}?${charged}`)) return;
    const result=await post({userId:row.user_id,action:'grant',planId:grantPlan});
    if (!result.ok) { setError(result.error==='provider_cancel_failed'?'No se pudo cancelar el cobro, así que no se le dio el plan: se le seguiría cobrando. Probá de nuevo en un rato.':'No se pudo dar el plan. Probá de nuevo.'); return; }
    setSaved(`Listo: ${row.store_name||'la tienda'} tiene ${planName(grantPlan)} sin cargo.${result.canceled?' El cobro quedó cancelado.':''}`);
    refresh();
  }
  async function revoke(row:Row) {
    if (!window.confirm(`¿Quitarle el plan sin cargo a ${row.store_name||row.email}? Pasa a Gratis y conserva sus datos.`)) return;
    const result=await post({userId:row.user_id,action:'revoke'});
    if (!result.ok) { setError('No se pudo quitar el plan. Probá de nuevo.'); return; }
    setSaved('Listo: la tienda pasó a Gratis.');
    refresh();
  }
  async function extendTrial(row:Row) {
    const days=Number(trialDays);
    const result=await post({userId:row.user_id,action:'extend_trial',days});
    if (!result.ok) { setError(result.error==='trial_not_available'?'Esta tienda ya tiene un plan: no hay prueba que alargar.':'No se pudo alargar la prueba. Probá de nuevo.'); return; }
    setSaved(`Listo: la prueba dura hasta el ${date(result.trialEndsAt??null)}.`);
    refresh();
  }
  async function saveSeats(row:Row) {
    const raw=seatDraft.trim();
    const value=raw===''?null:Number(raw);
    if (value!==null&&(!Number.isInteger(value)||value<1||value>500)) { setError('Poné un número entero entre 1 y 500, o dejalo vacío.'); return; }
    const result=await post({userId:row.user_id,action:'seats',seats:value});
    if (!result.ok) { setError(result.error==='store_not_linked'?'Esa tienda todavía no tiene equipo: el dueño tiene que entrar una vez con email o Google.':'No se pudieron guardar los lugares.'); return; }
    setSaved(value===null?'Listo: quedó sin lugares definidos.':`Listo: ${value} ${value===1?'persona':'personas'} pueden entrar a la tienda.`);
    void load(query);
  }
  async function markTest(row:Row,test:boolean) {
    const result=await post({userId:row.user_id,action:'test',test});
    if (!result.ok) { setError('No se pudo guardar. Probá de nuevo.'); return; }
    setSaved(test?'Listo: es una cuenta de prueba y ya no cuenta en los números.':'Listo: vuelve a contar como cliente.');
    refresh();
  }
  async function sendTest() {
    setTestState('Enviando…');
    const response=await fetch('/api/admin/test-email',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:testKind})});
    const data=await response.json().catch(()=>({})) as {sent?:boolean;reason?:string};
    setTestState(data.sent?'Listo: revisá tu bandeja de entrada.':`No se pudo mandar (${data.reason||response.status}).`);
  }

  if (forbidden) return <main className="own"><style>{css}</style><div className="own-box"><h1>Administración</h1><p className="own-sub">No tenés acceso a esta página. Entrá a Rentia con el email de un dueño y volvé a abrirla.</p></div></main>;

  const stats:[string,number,string][]=[['Tiendas',totals.all,'#8ea6b8'],['En prueba',totals.trial,'#ffd23f'],['Pagando',totals.paying,'#5be08f'],['Se dieron de baja',totals.canceled,'#ff8f80'],['Sin cargo',totals.complimentary,'#5fe8d9']];
  const problems=realProblems(status);
  const pending=(billing?.refunds.length||0)+(billing?.withdrawals.length||0);

  return <main className="own"><style>{css}</style><div className="own-box">
    <h1>Administración</h1>
    <p className="own-sub">Cómo viene Rentia y las tiendas que la usan.</p>

    <nav className="own-tabs" aria-label="Secciones">{TABS.map(([id,label])=><button type="button" key={id} className={`own-tab ${tab===id?'on':''}`} aria-current={tab===id?'page':undefined} onClick={()=>goTo(id)}>{label}{id==='devoluciones'&&pending>0&&<i>{pending}</i>}{id==='estado'&&problems>0&&<i>{problems}</i>}</button>)}</nav>

    {tab==='resumen'&&<SummarySection data={summary} failed={summaryFailed} stats={stats.map(([label,value,color])=>[label,everyone===null?null:value,color])} pendingRefunds={pending} onRefunds={()=>goTo('devoluciones')} onStore={openById} reload={loadSummary}/>}
    {tab==='estado'&&<StatusSection data={status} failed={statusFailed} channelName={id=>CHANNELS[id]?.[0]||id} onStore={openById}/>}
    {tab==='cambios'&&<LogSection data={status} failed={statusFailed} onStore={openById}/>}
    {tab==='cobros'&&<PaymentsSection data={summary} failed={summaryFailed} onStore={openById} reload={loadSummary}/>}
    {tab==='devoluciones'&&<RefundsSection data={billing} reload={async()=>{await loadBilling();void loadSummary();void loadStatus();}}/>}

    {tab==='tiendas'&&<>
    <div className="own-bar">
      <input className="own-input own-search" placeholder="Buscar por tienda, dueño o email" value={query} onChange={event=>setQuery(event.target.value)} aria-label="Buscar tiendas"/>
      <div className="own-chips" role="group" aria-label="Filtrar tiendas">{FILTERS.filter(([id])=>id==='all'||counts[id]>0||filter===id).map(([id,label])=><button type="button" key={id} className={`own-chip ${filter===id?'on':''}`} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}<small>{counts[id]}</small></button>)}</div>
      {visible.length>0&&<button type="button" className="own-btn own-export" onClick={()=>downloadStores(visible)}>Descargar en Excel</button>}
    </div>

    {error&&!open&&<p role="alert" className="own-alert">{error}</p>}

    <div className="own-table">
      <div className="own-row head"><span>Tienda</span><span>Situación</span><span>Alta</span><span/></div>
      {rows===null?<div className="own-empty">Cargando…</div>:visible.length===0?<div className="own-empty">{query||filter!=='all'?'No hay tiendas con ese filtro.':'Todavía no hay tiendas.'}</div>:
      visible.map(row=>{const info=situation(row);return <div className="own-row" key={row.user_id} onClick={()=>openStore(row)}>
        <div className="own-store"><b>{row.store_name||'Sin nombre'}{row.is_test&&<span className="own-test">De prueba</span>}</b><small>{[row.owner_name,row.email].filter(Boolean).join(' · ')}</small></div>
        <div className="own-sit"><span className={`own-tag ${info.tone}`}>{info.label}</span><small>{info.detail}</small></div>
        <div className="own-when" title={date(row.created_at)}>{ago(row.created_at)}</div>
        <button type="button" className="own-btn" onClick={event=>{event.stopPropagation();openStore(row);}}>Gestionar</button>
      </div>;})}
    </div>

    {rows!==null&&(hiddenTests>0||showTests)&&<p className="own-hidden">{showTests?'Estás viendo también las cuentas de prueba.':hiddenTests===1?'1 cuenta de prueba oculta.':`${hiddenTests} cuentas de prueba ocultas.`} <button type="button" className="own-link" onClick={()=>setShowTests(value=>!value)}>{showTests?'Ocultar':'Mostrar'}</button></p>}
    </>}

    {tab==='mails'&&<section>
      <h2 className="own-h2">Mails de prueba</h2>
      <div className="own-card">
        <p>Mandate a vos mismo cualquiera de los mails que reciben las tiendas, para ver cómo llegan.</p>
        <select className="own-input" value={testKind} onChange={event=>setTestKind(event.target.value)} aria-label="Mail de prueba">{TEST_EMAILS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>
        <button type="button" className="own-btn" onClick={()=>void sendTest()}>Mandarme este mail</button>
        <span style={{color:'#9bb0c3',fontSize:13}}>{testState}</span>
      </div>
    </section>}
  </div>

  {open&&<StoreDrawer key={open.user_id} row={open} trialDays={trialDays} setTrialDays={setTrialDays} onExtend={()=>void extendTrial(open)} saveNote={async note=>(await fetch('/api/admin/accounts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:open.user_id,action:'note',note})}).catch(()=>null))?.ok===true} busy={busy} error={error} saved={saved} memberCap={memberCap} grantPlan={grantPlan} setGrantPlan={setGrantPlan} seatDraft={seatDraft} setSeatDraft={setSeatDraft} onGrant={()=>void grant(open)} onRevoke={()=>void revoke(open)} onSeats={()=>void saveSeats(open)} onTest={test=>void markTest(open,test)} onClose={()=>setOpenId(null)}/>}
  </main>;
}

function StoreDrawer({row,trialDays,setTrialDays,onExtend,saveNote,busy,error,saved,memberCap,grantPlan,setGrantPlan,seatDraft,setSeatDraft,onGrant,onRevoke,onSeats,onTest,onClose}:{row:Row;trialDays:string;setTrialDays:(value:string)=>void;onExtend:()=>void;saveNote:(note:string)=>Promise<boolean>;busy:boolean;error:string;saved:string;memberCap:number;grantPlan:string;setGrantPlan:(value:string)=>void;seatDraft:string;setSeatDraft:(value:string)=>void;onGrant:()=>void;onRevoke:()=>void;onSeats:()=>void;onTest:(test:boolean)=>void;onClose:()=>void}) {
  const info=situation(row);
  const type=kind(row);
  const channels=(row.channels||'').split(',').filter(Boolean);
  const draftNumber=Number(seatDraft);
  return <>
    <div className="own-shade" onClick={onClose}/>
    <aside className="own-drawer" role="dialog" aria-modal="true" aria-label={`Tienda ${row.store_name||row.email}`}>
      <div className="own-dHead"><div><h2>{row.store_name||'Sin nombre'}</h2><p>{row.owner_name?`${row.owner_name} · `:''}<a href={`mailto:${row.email}`}>{row.email}</a></p></div><button type="button" className="own-x" onClick={onClose} aria-label="Cerrar">×</button></div>
      <span className={`own-tag ${info.tone}`}>{info.label}</span>
      <p style={{margin:'8px 0 18px',color:'#9bb0c3',fontSize:14}}>{info.detail}</p>

      {error&&<p role="alert" className="own-alert">{error}</p>}
      {saved&&<p role="status" className="own-alert" style={{background:'#0f3532',color:'#9ff3e9'}}>{saved}</p>}

      <section className="own-sec">
        <h3>Datos</h3>
        <dl className="own-kv">
          <dt>Alta</dt><dd>{date(row.created_at)} <span style={{color:'#8ea6b8'}}>({ago(row.created_at)})</span></dd>
          <dt>Canales</dt><dd>{channels.length?channels.map(id=>{const [label,color]=CHANNELS[id]||[id,'#a78bfa'];return <span className="own-ch" key={id}><i style={{background:color}}/>{label}</span>;}):<span style={{color:'#8ea6b8'}}>Todavía no conectó ninguno</span>}</dd>
        </dl>
      </section>

      <StoreDetail userId={row.user_id} channelName={id=>CHANNELS[id]?.[0]||id} mailName={emailName} saveNote={saveNote}/>

      {['trial','ended','free'].includes(type)&&!row.has_charge&&<section className="own-sec">
        <h3>Prueba gratis</h3>
        <p>{type==='trial'?`Termina el ${date(row.trial_ends_at)}. Los días se suman a esa fecha.`:'No está en prueba. Si le das días, vuelve a tener todo Rentia desde hoy.'}</p>
        <div className="own-inline">
          <select className="own-input" value={trialDays} onChange={event=>setTrialDays(event.target.value)} aria-label="Días de prueba">{['7','14','30'].map(days=><option key={days} value={days}>{days} días más</option>)}</select>
          <button type="button" className="own-btn" disabled={busy} onClick={onExtend}>Alargar la prueba</button>
        </div>
        <p className="note" style={{marginTop:10}}>No se le manda ningún mail: avisale vos.</p>
      </section>}

      <section className="own-sec">
        <h3>Plan sin cargo</h3>
        {type==='complimentary'?<>
          <p>Tiene <b>{planName(row.plan_id)}</b> regalado: no pasa por Mercado Pago y no vence.</p>
          <button type="button" className="own-btn danger" disabled={busy} onClick={onRevoke}>Quitar el plan sin cargo</button>
          <p className="note" style={{marginTop:10}}>Si lo quitás, pasa a Gratis. No se borra ningún dato.</p>
        </>:<>
          <p>Le das un plan completo sin cobrarle. No pasa por Mercado Pago y no vence hasta que lo quites.</p>
          {row.has_charge&&<p className="warn">Hoy se le cobra por {row.provider==='shopify'?'Shopify':'Mercado Pago'}. Al darle el plan, ese cobro se cancela solo. Lo que ya pagó no se devuelve.</p>}
          <div className="own-inline">
            <select className="own-input" value={grantPlan} onChange={event=>setGrantPlan(event.target.value)} aria-label="Plan a regalar">{GRANTABLE.map(id=><option key={id} value={id}>{PLAN_NAMES[id]}</option>)}</select>
            <button type="button" className="own-btn primary" disabled={busy} onClick={onGrant}>Dar sin cargo</button>
          </div>
        </>}
      </section>

      <section className="own-sec">
        <h3>Equipo</h3>
        {row.plan_id!=='enterprise'?<p className="note">Los lugares vienen con el plan ({planName(row.plan_id)}). Solo en Enterprise los definís vos.</p>
        :!row.organization_id?<p className="note">Todavía no se puede: el dueño tiene que entrar una vez a Rentia con su email o con Google. Después aparece acá.</p>
        :<>
          <p>{row.team_limit===null?<>Todavía no tiene lugares definidos, así que <b>no puede invitar a nadie</b>.</>:<>Pueden entrar <b>{row.team_limit} {row.team_limit===1?'persona':'personas'}</b>, contando al dueño.</>}</p>
          <div className="own-inline">
            <input className="own-input" style={{width:90}} type="number" min={1} max={500} placeholder="—" value={seatDraft} onChange={event=>setSeatDraft(event.target.value)} aria-label="Cantidad de personas"/>
            <span style={{color:'#9bb0c3',fontSize:14}}>personas</span>
            <button type="button" className="own-btn primary" disabled={busy||seatDraft.trim()===(row.team_limit===null?'':String(row.team_limit))} onClick={onSeats}>Guardar</button>
          </div>
          <p className="note" style={{marginTop:10}}>El dueño cuenta como una. Dejalo vacío para que no pueda invitar.</p>
          {draftNumber>memberCap&&<p className="warn">Con el plan actual de Clerk entran como máximo {memberCap} personas por tienda. Podés guardar {draftNumber}, pero no van a poder entrar más de {memberCap} hasta ampliarlo.</p>}
        </>}
      </section>

      <section className="own-sec">
        <h3>Cuenta de prueba</h3>
        <p>{row.is_test?'No cuenta como cliente en los números y queda oculta en la lista.':'Cuenta como cliente en los números.'}</p>
        <button type="button" className="own-btn" disabled={busy} onClick={()=>onTest(!row.is_test)}>{row.is_test?'Es un cliente de verdad':'Marcar como cuenta de prueba'}</button>
        <p className="note" style={{marginTop:10}}>Solo cambia lo que ves acá. La tienda sigue funcionando igual.</p>
      </section>
    </aside>
  </>;
}
