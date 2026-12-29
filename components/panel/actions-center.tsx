'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Check, ChevronDown, Clock3, EyeOff, ExternalLink, Info, Trophy } from 'lucide-react';
import { useMoney, type Dashboard, type ProductAnalyticsRow } from '../../app/panel/shared';
import { alertMarkOf, alertState, cameBack, isHidden, markBase, markUntil, timedMark, type AlertMark, type AlertReads } from '../../lib/alert-marks';
import { byImportance, urgentAlerts, type AlertSettings, type BusinessAlert } from '../../lib/alerts';
import { bestAds } from '../../lib/best-ads';
import { campaignMargins, type CampaignProfitRow } from '../../lib/campaign-profit';
import { creativeActions } from '../../lib/creative-actions';
import type { CreativeRow } from '../../lib/creative-analysis';
import type { StockLink } from '../../lib/inventory-plan';
import { opportunities } from '../../lib/opportunities';
import { alertsNoBaseNote, comparisonBase } from '../../lib/period-compare';
import AlertSettingsCard from './alert-settings';
import { alertTone } from './alerts-bell';
import '../../app/panel/area-acciones.css';

const CHIP:Record<BusinessAlert['kind'],string>={danger:'Urgente',warning:'Para revisar',info:'Oportunidad',success:'En orden'};
const dayText=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${iso}T12:00:00Z`));
const ratio=(value:number)=>`${value.toFixed(2).replace('.',',')}x`;
type Marks={reads:AlertReads|null;mark:(alerts:BusinessAlert[],state:AlertMark)=>void;restore:(alert:BusinessAlert)=>void};

function ActionRow({alert,marks,onOpen}:{alert:BusinessAlert;marks:Marks;onOpen:(alert:BusinessAlert)=>void}) {
  const money=useMoney(),tone=alertTone[alert.kind],back=marks.reads?cameBack(alert,marks.reads):null;
  return <li className={`p-act-row p-act-${tone}`}>
    <span className={`p-aic p-tone-${tone}`} aria-hidden="true">{alert.icon}</span>
    <div className="p-act-body">
      <span className={`p-chip p-${tone}`}>{CHIP[alert.kind]}</span>
      <b className="p-act-title">{alert.title}</b>
      <p>{alert.detail}</p>
      {back==='done'&&<p className="p-act-back">La marcaste como hecha hace una semana y sigue pasando.</p>}
      {back==='snoozed'&&<p className="p-act-back">Te la recordamos hoy, como pediste.</p>}
    </div>
    {alert.amount&&<div className="p-act-money"><b className="p-mono">{money(alert.amount.value)}</b><small>{alert.amount.label}</small></div>}
    <div className="p-act-foot">
      {alert.href?<a className="p-btn p-small p-primary" href={alert.href} target="_blank" rel="noopener noreferrer">Resolver en Meta <ExternalLink className="p-i" aria-hidden="true"/></a>
        :<button type="button" className={`p-btn p-small${alert.kind==='danger'?' p-primary':''}`} onClick={()=>onOpen(alert)}>{alert.action} <ArrowRight className="p-i" aria-hidden="true"/></button>}
      <span className="p-act-marks">
        <button type="button" onClick={()=>marks.mark([alert],timedMark('done'))} aria-label={`Ya lo hice: ${alert.title}`}><Check aria-hidden="true"/>Ya lo hice</button>
        <button type="button" onClick={()=>marks.mark([alert],timedMark('snoozed'))} aria-label={`Recordámelo en 7 días: ${alert.title}`}><Clock3 aria-hidden="true"/>Recordámelo en 7 días</button>
        <button type="button" onClick={()=>marks.mark([alert],'dismissed')} aria-label={`Ocultar: ${alert.title}`}><EyeOff aria-hidden="true"/>Ocultar</button>
      </span>
    </div>
  </li>;
}

function savedText(alert:BusinessAlert,reads:AlertReads) {
  const mark=alertMarkOf(alert,reads),until=mark&&markUntil(mark);
  if(!mark||!until)return 'Oculta. Vuelve sola si empeora.';
  return markBase(mark)==='done'?`Hecha. Si el ${dayText(until)} sigue pasando, vuelve.`:`Vuelve el ${dayText(until)}.`;
}

// Acciones: primero lo que hay que resolver (lo mismo que cuentan la campanita y el menú) y después lo que puede
// dejar más plata. Toda la página mira siempre los últimos 30 días, sin importar el período elegido arriba.
export default function ActionsCenter({dashboard,previous,products,stockLinks,campaigns,alerts,marks,ready,metaStopped,sees,alertSettings,canManage,onAlertSettings,onOpen,onNavigate}:{dashboard:Dashboard|null;previous?:{totalOrders:number;totalRevenue:number}|null;products:ProductAnalyticsRow[]|null;stockLinks:StockLink[];campaigns:CampaignProfitRow[];alerts:BusinessAlert[];marks:Marks;ready:boolean;metaStopped:boolean;sees:(section:string)=>boolean;alertSettings:AlertSettings;canManage:boolean;onAlertSettings:(settings:AlertSettings)=>void;onOpen:(alert:BusinessAlert)=>void;onNavigate:(section:string)=>void}) {
  const money=useMoney();
  const [creatives,setCreatives]=useState<{ads:CreativeRow[];currency:string|null}|null>(null);
  const [carts,setCarts]=useState<{pendingContact:number;pendingContactValue:number}|null>(null);
  const [searching,setSearching]=useState(true);
  const seesAds=sees('publicidad'),seesCarts=sees('carritos');
  useEffect(()=>{
    const controller=new AbortController(),get=(url:string)=>fetch(url,{cache:'no-store',signal:controller.signal}).then(response=>response.ok?response.json():null).catch(()=>null);
    void Promise.all([
      seesAds?get('/api/ads/creatives?days=30').then(data=>{if(data?.connected&&Array.isArray(data.ads))setCreatives({ads:data.ads,currency:data.currency});}):null,
      seesCarts?get('/api/insights/carts?days=30').then(data=>{if(data&&typeof data.pendingContact==='number')setCarts({pendingContact:data.pendingContact,pendingContactValue:Number(data.pendingContactValue)||0});}):null,
    ]).then(()=>{if(!controller.signal.aborted)setSearching(false);});
    return ()=>controller.abort();
  },[seesAds,seesCarts]);

  const metrics=dashboard?.metrics,margin=campaignMargins(dashboard).meta,averageTicket=dashboard?.channels?.find(row=>row.provider==='tiendanube')?.aov||null;
  const ads=creatives?creativeActions({ads:creatives.ads,campaigns,margin,averageTicket,periodText:'en los últimos 30 días',money:value=>money(value,creatives.currency||'ARS'),stopped:metaStopped}):[];
  const urgent=urgentAlerts(alerts);
  const better=[...alerts.filter(item=>item.kind==='info'),...opportunities({newCarts:alerts.find(item=>item.id==='carts-new')?.things?.length,carts,products:sees('inventario')?products:null,stockLinks,taxSetup:sees('configuracion')?dashboard?.taxSetup:null,money}),...ads].sort(byImportance);
  const reads=marks.reads||{},hidden=(alert:BusinessAlert)=>isHidden(alertState(alert,reads));
  const toSolve=urgent.filter(alert=>!hidden(alert)),toWin=better.filter(alert=>!hidden(alert)),saved=[...urgent,...better].filter(hidden);

  const contribution=metrics?metrics.revenue-metrics.productCost-metrics.shipping-metrics.commissions-metrics.taxes-metrics.additional:0;
  const breakEvenRoas=metrics&&metrics.revenue>0&&contribution>0?metrics.revenue/contribution:0;
  const sold=(products||[]).filter(row=>row.units_sold>0),topProduct=[...sold].filter(row=>row.profit>0).sort((a,b)=>b.profit-a.profit)[0];
  // Solo las activas: sobre una campaña pausada ya no hay nada que hacer (igual que la alerta).
  const losing=campaigns.filter(row=>row.verdict==='pierde'&&row.active).length;
  const bestCampaign=campaigns.filter(row=>row.verdict==='gana').sort((a,b)=>(b.profit||0)-(a.profit||0))[0];
  // Sin campaña rentable entera: los anuncios que más dejaron.
  const winnerAds=!bestCampaign&&creatives?bestAds(creatives.ads,{margin,averageTicket}):[];
  const winners=(topProduct?1:0)+(bestCampaign?1:0)+winnerAds.length;
  // Sin base en el período anterior no se avisan caídas de margen ni de ventas: una línea explica por qué.
  const noBase=Boolean(metrics)&&comparisonBase(previous)==='no';
  const count=toSolve.length;

  return <>
    <div className="p-head"><div><div className="p-eyebrow">CENTRO DE DECISIONES</div><h1>Qué necesita <em>tu atención hoy</em></h1><p>Rentia cruza tus ventas, costos, stock y publicidad y te dice qué hacer. Esta página mira siempre tus últimos 30 días.</p></div>{ready&&<div className="p-actions"><div className={`p-scorePill ${count?'':'p-ok'}`}><b>{count}</b><span>{count===1?'cosa para resolver':'cosas para resolver'}</span></div></div>}</div>

    <section className="p-card p-reveal p-act-block" aria-labelledby="p-act-solve">
      <div className="p-cardHead"><div><h3 id="p-act-solve">Para resolver</h3><span className="p-sub">Lo más urgente primero, y después lo que más plata mueve.</span></div></div>
      {!ready?<p className="p-empty" role="status">Revisando tus números…</p>
        :count?<ul className="p-act-list">{toSolve.map(alert=><ActionRow key={alert.id} alert={alert} marks={marks} onOpen={onOpen}/>)}</ul>
        :<p className="p-act-ok"><Check className="p-i" aria-hidden="true"/><span>{urgent.length?'No te queda nada para resolver. Lo que guardaste vuelve solo si empeora.':'Nada urgente: costos, margen, stock y publicidad están dentro de lo que configuraste.'}</span></p>}
      {noBase&&<div className="p-note p-cmp-actionNote"><Info aria-hidden="true"/><span>{alertsNoBaseNote(previous)}</span></div>}
    </section>

    {ready&&(toWin.length>0||searching||metaStopped)&&<section className="p-card p-reveal p-act-block" aria-labelledby="p-act-win">
      <div className="p-cardHead"><div><h3 id="p-act-win">Para ganar más</h3><span className="p-sub">No son urgentes: es plata quieta o números que faltan.</span></div></div>
      {toWin.length>0&&<ul className="p-act-list">{toWin.map(alert=><ActionRow key={alert.id} alert={alert} marks={marks} onOpen={onOpen}/>)}</ul>}
      {searching&&<p className="p-sub p-act-wait" role="status">Buscando más oportunidades…</p>}
      {metaStopped&&seesAds&&<div className="p-note p-act-stop"><Info aria-hidden="true"/><span>Cuando Meta vuelva a mostrar tus anuncios, vas a ver acá cuáles conviene apagar y a cuáles subirles el presupuesto.</span></div>}
    </section>}

    {ready&&saved.length>0&&<details className="p-card p-act-saved"><summary><span><b>{saved.length===1?'1 guardada':`${saved.length} guardadas`}</b><small className="p-sub">Lo que marcaste como hecho, para después u oculto</small></span><ChevronDown className="p-i" aria-hidden="true"/></summary>
      <ul>{saved.map(alert=><li key={alert.id}><span><b>{alert.title}</b><small className="p-sub">{savedText(alert,reads)}</small></span><button type="button" className="p-btn p-small" onClick={()=>marks.restore(alert)} aria-label={`Volver a mostrar: ${alert.title}`}>Volver a mostrar</button></li>)}</ul></details>}

    <div className="p-grid p-g4" style={{marginBottom:16}}>{([['ROAS de equilibrio estimado',breakEvenRoas?ratio(breakEvenRoas):'—','Por debajo de esto, la publicidad pierde plata'],['Campañas activas que pierden',campaigns.length?String(losing):'—','Ganancia estimada negativa'],['Productos con pérdida',products?String(sold.filter(row=>row.profit<0).length):'—','Con ventas en estos 30 días'],['Productos con poco stock',products?String(products.filter(row=>row.stock!==null&&row.units_sold>0&&(row.days_stock===null||row.days_stock<=alertSettings.stockDays)).length):'—',`Les queda para ${alertSettings.stockDays} días o menos`]] as const).map(([label,value,detail],index)=><div className="p-card p-kpi p-reveal" style={{'--i':index} as React.CSSProperties} key={label}><small>{label}</small><b className="p-mono">{value}</b><span className="p-sub" style={{fontSize:11.5}}>{detail}</span></div>)}</div>

    {winners>0&&<div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">LO QUE ESTÁ FUNCIONANDO</span><h3>Ganadores de los últimos 30 días</h3>{winnerAds.length>0&&<span className="p-sub">Ninguna campaña entera dio ganancia, así que te mostramos los anuncios que mejor anduvieron.</span>}</div><Trophy className="p-i" aria-hidden="true" style={{flex:'none'}}/></div>
      <div className={`p-grid ${winners>=3?'p-g3':winners===2?'p-g2':''}`}>
        {winnerAds.map(ad=><div className="p-win" key={ad.adId}><small>Anuncio que más dejó</small><b title={ad.name} translate="no">{ad.name}</b><span className="p-sub">Dejó <b className="p-pos">{money(ad.profit||0,creatives?.currency||'ARS')}</b> de ganancia estimada después de publicidad</span></div>)}
        {topProduct&&<div className="p-win"><small>Producto más rentable</small><b translate="no">{topProduct.product_name}</b><span className="p-sub">{money(topProduct.profit)} de ganancia antes de publicidad · {topProduct.margin.toFixed(1).replace('.',',')} % de margen</span></div>}
        {bestCampaign&&<div className="p-win"><small>Campaña que más ganancia deja</small><b translate="no">{bestCampaign.name}</b><span className="p-sub">{money(bestCampaign.profit||0)} estimados · ROAS {ratio(bestCampaign.roas)} frente a un equilibrio de {ratio(bestCampaign.breakEvenRoas||0)}</span></div>}
      </div></div>}
    <AlertSettingsCard key={JSON.stringify(alertSettings)} settings={alertSettings} canManage={canManage} onSaved={onAlertSettings}/>
    <div className="p-note p-reveal" style={{marginTop:16}}><b>Sobre las campañas:</b> la ganancia por campaña es una estimación con las ventas que atribuye cada plataforma y tu margen real. La ves en detalle en <button type="button" className="p-linkBtn" onClick={()=>onNavigate('publicidad:ganancia')}>Publicidad → Ganancia por campaña</button>.</div>
  </>;
}
