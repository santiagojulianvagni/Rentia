'use client';

// Pantalla que se puede tocar de la página "Resumen semanal y alertas". Datos ilustrativos.
// Sigue al panel: resumen de lunes a domingo contra la semana anterior (weekly-summary.tsx), alertas
// de la campana con los umbrales de la tienda (lib/alerts.ts) y el mail de los lunes (lib/email/templates.ts).
import './resumen-semanal-y-alertas.css';
import { useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react';

type Totals={revenue:number;orders:number;profit:number;ads:number};
type Week={label:string;short:string;now:Totals;before:Totals;days:[string,number][];products:[string,number,number][];campaigns:[string,string,'gana'|'pierde',number][];hurt:string};

// La semana más reciente primero. "before" es la semana anterior a cada una.
const WEEKS:Week[]=[
  {label:'7 al 13 de diciembre',short:'7 dic al 13 dic',now:{revenue:7420000,orders:158,profit:1290000,ads:1310000},before:{revenue:6890000,orders:149,profit:1470000,ads:1120000},
    days:[['lun 7',1020000],['mar 8',1110000],['mié 9',990000],['jue 10',1480000],['vie 11',1150000],['sáb 12',860000],['dom 13',810000]],
    products:[['Sérum vitamina C',41,496920],['Crema niacinamida',38,435860],['Protector solar FPS 50',96,221760]],
    campaigns:[['Remarketing carrito','Meta','pierde',-182000],['Sérum · Advantage+','Meta','gana',264000],['Búsqueda de marca','Google','gana',118000]],
    hurt:'Vendiste más, pero ganaste menos'},
  {label:'30 de noviembre al 6 de diciembre',short:'30 nov al 6 dic',now:{revenue:6890000,orders:149,profit:1470000,ads:1120000},before:{revenue:8960000,orders:201,profit:1610000,ads:1690000},
    days:[['lun 30',1090000],['mar 1',1240000],['mié 2',1050000],['jue 3',980000],['vie 4',1010000],['sáb 5',780000],['dom 6',740000]],
    products:[['Crema niacinamida',40,458800],['Sérum vitamina C',35,424200],['Protector solar FPS 50',88,203280]],
    campaigns:[['Sérum · Advantage+','Meta','gana',231000],['Búsqueda de marca','Google','gana',96000]],
    hurt:'Después del Black Friday vendiste menos, pero con mejor margen'},
  {label:'23 al 29 de noviembre',short:'23 nov al 29 nov',now:{revenue:8960000,orders:201,profit:1610000,ads:1690000},before:{revenue:6540000,orders:141,profit:1350000,ads:1050000},
    days:[['lun 23',880000],['mar 24',910000],['mié 25',940000],['jue 26',1020000],['vie 27',2310000],['sáb 28',1610000],['dom 29',1290000]],
    products:[['Sérum vitamina C',62,751440],['Crema niacinamida',51,584970],['Protector solar FPS 50',120,277200]],
    campaigns:[['Remarketing carrito','Meta','pierde',-64000],['Black Friday · Catálogo','Meta','gana',402000],['Videos de rutina','TikTok','gana',88000]],
    hurt:'En la semana del Black Friday las ventas subieron más que la ganancia'},
];

// Datos de la campana: el período del panel es la última semana, contra la anterior.
const STOCK:[string,number,number][]=[['Protector solar FPS 50',58,6],['Agua micelar 400 ml',41,9],['Crema niacinamida',96,18],['Sérum vitamina C',140,24]];
type Alert={id:string;kind:'r'|'a';title:string;detail:string;action:string};
const FIXED_ALERTS:Alert[]=[
  {id:'dispatch',kind:'r',title:'1 venta de Mercado Libre atrasada para despachar',detail:'Ya pasó el plazo que dio Mercado Libre. Despachala cuanto antes: cada demora cuenta para tu reputación.',action:'Ver despachos'},
  {id:'campaigns',kind:'r',title:'1 campaña activa pierde plata',detail:'Remarketing carrito perdió $\u00a0182.000 estimados. Pausala o bajale el presupuesto en Meta.',action:'Ver ganancia por campaña'},
  {id:'costs',kind:'r',title:'4 SKU sin costo',detail:'La ganancia de las órdenes con estos productos puede estar sobreestimada.',action:'Completar costos'},
  {id:'import',kind:'a',title:'Mañana vence el saldo de Envases China: US$\u00a03.200',detail:'Tenelo en cuenta en tu plata disponible. Cuando lo pagues, marcalo como pagado.',action:'Ver importaciones'},
];

const money=(value:number)=>`${value<0?'−\u00a0':''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const num=(value:number)=>value.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1});
const change=(now:number,before:number)=>before?(now-before)/Math.abs(before)*100:0;
const signed=(value:number,unit=' %')=>`${value>0?'+':value<0?'−':''}${unit===' pts'?num(Math.abs(value)):Math.abs(Math.round(value))}${unit}`;
const marginOf=(totals:Totals)=>totals.profit/totals.revenue*100;
const mailDelta=(now:number,before:number)=>{const value=Math.round((now/before-1)*100);return `${value>0?'▲ +':value<0?'▼ ':''}${value} %`;};

function Kpis({week}:{week:Week}) {
  const {now,before}=week,marginDelta=marginOf(now)-marginOf(before);
  const items:[string,string,number,string,boolean?][]=[
    ['Facturación',money(now.revenue),change(now.revenue,before.revenue),' %'],
    ['Ganancia',money(now.profit),change(now.profit,before.profit),' %'],
    ['Margen real',`${num(marginOf(now))} %`,marginDelta,' pts'],
    ['Órdenes',now.orders.toLocaleString('es-AR'),change(now.orders,before.orders),' %'],
    ['Inversión publicitaria',money(now.ads),change(now.ads,before.ads),' %',true],
    ['Ticket promedio',money(now.revenue/now.orders),change(now.revenue/now.orders,before.revenue/before.orders),' %'],
  ];
  return <><div className="rsKpis">{items.map(([label,value,delta,unit,inverse])=>{
    const tone=Math.abs(delta)<(unit===' pts'?.5:1)?'p':inverse?(delta>0?'a':'g'):delta>0?'g':'r';
    return <div key={label} className={`rsKpi${label==='Ganancia'?' hero':''}`}><small>{label}</small><b>{value}</b><i className={`pnState ${tone}`}>{signed(delta,unit)}</i></div>;
  })}</div><small className="rsCaption">Cambios frente a la semana anterior. La ganancia y el margen son reales: después de productos, envíos, comisiones, publicidad y gastos fijos.</small></>;
}

export default function WeeklyAlertsDemo() {
  const [tab,setTab]=useState<'semana'|'alertas'|'mail'>('semana');
  const [offset,setOffset]=useState(0);
  const [day,setDay]=useState<string|null>(null);
  const [marginMin,setMarginMin]=useState(10);
  const [marginDrop,setMarginDrop]=useState(5);
  const [stockDays,setStockDays]=useState(14);
  const [seen,setSeen]=useState<string[]>([]);
  const [hidden,setHidden]=useState<string[]>([]);
  const [weeklyEmail,setWeeklyEmail]=useState(true);
  const week=WEEKS[offset];

  const story=useMemo(()=>{
    const {now,before}=week;
    const best=week.days.reduce((top,item)=>item[1]>top[1]?item:top);
    const losing=week.campaigns.find(item=>item[2]==='pierde'),winning=week.campaigns.find(item=>item[2]==='gana');
    return {best,lines:[
      `Vendiste ${money(now.revenue)} en ${now.orders} órdenes (${signed(change(now.revenue,before.revenue))} frente a la semana anterior) y te quedó una ganancia de ${money(now.profit)}, un margen de ${num(marginOf(now))} %.`,
      `Tu mejor día fue el ${best[0]}, con ${money(best[1])}.`,
      `El producto que más ganancia dejó fue ${week.products[0][0]}: ${money(week.products[0][2])} antes de publicidad.`,
      losing?`Ojo: la campaña ${losing[0]} perdió ${money(Math.abs(losing[3]))} estimados.`:winning?`La campaña ${winning[0]} dejó ${money(winning[3])} de ganancia estimada.`:'',
    ].filter(Boolean)};
  },[week]);

  // Mismas reglas que la campana del panel, con los datos de la última semana.
  const alerts=useMemo(()=>{
    const current=WEEKS[0],margin=marginOf(current.now),previous=marginOf(current.before),drop=previous-margin;
    const list=[...FIXED_ALERTS];
    if(margin<marginMin)list.push({id:'margin-low',kind:'a',title:`Margen real de ${num(margin)} %`,detail:`Está por debajo del mínimo que configuraste (${marginMin} %). Es después de productos, envíos, comisiones, publicidad y gastos fijos.`,action:'Ver desglose'});
    if(drop>=marginDrop)list.push({id:'margin-drop',kind:'a',title:`El margen real bajó ${num(drop)} puntos`,detail:`Pasó de ${num(previous)} % a ${num(margin)} % frente a la semana anterior.`,action:'Ver desglose'});
    const low=STOCK.filter(item=>item[2]<=stockDays);
    if(low.length)list.push({id:'stock',kind:'a',title:`${low.length} SKU ${low.length===1?'requiere':'requieren'} reposición`,detail:`${low[0][0]} tiene ${low[0][1]} unidades y ${low[0][2]} días estimados de stock.`,action:'Revisar inventario'});
    return list.sort((a,b)=>(a.kind==='r'?0:1)-(b.kind==='r'?0:1));
  },[marginMin,marginDrop,stockDays]);
  // Como en el panel, una alerta vuelve a aparecer si cambia lo que dice.
  const keyOf=(alert:Alert)=>`${alert.id}:${alert.title}`;
  const visible=alerts.filter(alert=>!hidden.includes(keyOf(alert)));
  const unseen=visible.filter(alert=>!seen.includes(keyOf(alert)));
  const markSeen=(keys:string[])=>setSeen(current=>Array.from(new Set([...current,...keys])));

  const {now,before}=week;
  const headline=now.profit>before.profit?'Ganaste más que la semana anterior':now.revenue>before.revenue?'Vendiste más que la semana anterior':'Así le fue a tu tienda esta semana';
  const revenueChange=change(now.revenue,before.revenue),profitChange=change(now.profit,before.profit),marginDelta=marginOf(now)-marginOf(before);
  const losing=week.campaigns.find(item=>item[2]==='pierde');
  const selectedDay=week.days.find(item=>item[0]===day)||story.best;
  const maxDay=Math.max(...week.days.map(item=>item[1]));

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Resumen y alertas</b><span>{tab==='alertas'?'Período: 7 al 13 de diciembre':`Semana del ${week.label}`}</span>
      <div className="pnSeg rsSeg" role="group" aria-label="Qué ver">
        {([['semana','Resumen semanal'],['alertas','Alertas'],['mail','Mail del lunes']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} aria-label={id==='alertas'&&unseen.length>0?`${label}: ${unseen.length} ${unseen.length===1?'nueva':'nuevas'}`:undefined} className={tab===id?'on':''} onClick={()=>setTab(id)}>{label}{id==='alertas'&&unseen.length>0&&<em aria-hidden="true">{unseen.length}</em>}</button>)}
      </div>
    </div>

    {tab!=='alertas'&&<div className="rsWeek">
      <button type="button" onClick={()=>{setOffset(value=>Math.min(WEEKS.length-1,value+1));setDay(null);}} disabled={offset===WEEKS.length-1} aria-label="Semana anterior"><ChevronLeft aria-hidden="true"/></button>
      <button type="button" onClick={()=>{setOffset(value=>Math.max(0,value-1));setDay(null);}} disabled={offset===0} aria-label="Semana siguiente"><ChevronRight aria-hidden="true"/></button>
      <span>Semana del <b>{week.label}</b>, de lunes a domingo</span>
    </div>}

    {tab==='semana'&&<>
      <p className="pnHurt"><b>{week.hurt}:</b> ventas {signed(revenueChange)} y ganancia {signed(profitChange)} frente a la semana anterior; el margen real {marginDelta<0?'bajó':'subió'} {num(Math.abs(marginDelta))} puntos.{losing?` La campaña ${losing[0]} perdió ${money(Math.abs(losing[3]))}.`:''}</p>
      <div className="rsStory"><b>En pocas palabras</b>{story.lines.map(line=><p key={line}>{line}</p>)}</div>
      <Kpis week={week}/>
      <div className="rsCols">
        <div className="rsBox"><b>Día por día · facturación</b>
          <div className="rsDays">{week.days.map(([label,value])=><button type="button" key={label} className={selectedDay[0]===label?'on':''} aria-pressed={selectedDay[0]===label} aria-label={`${label}: ${money(value)}`} onClick={()=>setDay(label)}><i style={{height:`${Math.max(6,value/maxDay*100)}%`}}/>{label}</button>)}</div>
          <p className="rsDayNote">{selectedDay[0]===story.best[0]?'Mejor día: ':''}{selectedDay[0]}, <b>{money(selectedDay[1])}</b>. Tocá otro día para ver cuánto vendiste.</p>
        </div>
        <div className="rsBox"><b>Productos que más ganancia dejaron</b>
          <ol className="rsList">{week.products.map(([name,units,profit])=><li key={name}><span>{name}</span><small>{units} u.</small><b>{money(profit)}</b></li>)}</ol>
          <small className="rsCaption" style={{margin:'4px 0 0'}}>Antes de publicidad.</small>
          <div className="rsSub"><b>Campañas de la semana</b>
            <ul className="rsList">{week.campaigns.map(([name,platform,verdict,profit])=><li key={name}><span>{name} <small>· {platform}</small></span><i className={`pnState ${verdict==='gana'?'g':'r'}`}>{verdict==='gana'?'Gana':'Pierde'}</i><b className={profit<0?'neg':''}>{money(profit)}</b></li>)}</ul>
          </div>
        </div>
      </div>
    </>}

    {tab==='alertas'&&<>
      <div className="rsAlertsHead">
        <span><b>{unseen.length}</b> {unseen.length===1?'alerta nueva':'alertas nuevas'} de {visible.length}</span>
        {unseen.length>0&&<button type="button" className="rsLink" onClick={()=>markSeen(unseen.map(keyOf))}>Marcar todas como vistas</button>}
        {hidden.length>0&&<button type="button" className="rsLink" onClick={()=>setHidden([])}>Mostrar las ocultas</button>}
      </div>
      <div className="rsAlerts">
        {visible.length?visible.map(alert=>{const key=keyOf(alert),isNew=!seen.includes(key);return <div key={key} className={`rsAlert ${alert.kind}${isNew?' new':''}`}>
          <button type="button" onClick={()=>markSeen([key])}>
            <span className="rsAlertTop"><i className={`pnState ${alert.kind}`}>{alert.kind==='r'?'Urgente':'Revisar'}</i><b>{alert.title}</b>{isNew&&<span className="rsNewTag">Nueva</span>}</span>
            <small>{alert.detail}</small>
            <span className="rsGo">{alert.action}<ArrowRight aria-hidden="true"/></span>
          </button>
          <button type="button" className="rsHide" onClick={()=>setHidden(current=>[...current,key])} aria-label={`Ocultar: ${alert.title}`} title="Ocultar"><X aria-hidden="true"/></button>
        </div>;}):<div className="rsEmpty">Ocultaste todas las alertas. Si algo cambia, te volvemos a avisar.</div>}
      </div>
      <div className="rsSliders"><b>Cuándo avisarte · movelos y mirá qué alertas aparecen</b>
        <label><span>Margen mínimo<b>{marginMin} %</b></span><input type="range" min={0} max={30} value={marginMin} onChange={event=>setMarginMin(Number(event.target.value))}/><small>Avisar si el margen real queda por debajo.</small></label>
        <label><span>Caída de margen<b>{marginDrop} pts</b></span><input type="range" min={1} max={10} value={marginDrop} onChange={event=>setMarginDrop(Number(event.target.value))}/><small>Frente al período anterior.</small></label>
        <label><span>Stock mínimo<b>{stockDays} días</b></span><input type="range" min={3} max={30} value={stockDays} onChange={event=>setStockDays(Number(event.target.value))}/><small>Avisar cuando el stock alcance para menos días.</small></label>
      </div>
    </>}

    {tab==='mail'&&<>
      <div className="rsToggle">
        <label><input type="checkbox" checked={weeklyEmail} onChange={event=>setWeeklyEmail(event.target.checked)}/>Recibir el resumen semanal cada lunes</label>
        <span>{weeklyEmail?'Activado: llega al mail del propietario.':'Desactivado: no te llega ningún mail los lunes. El resumen sigue en el panel.'}</span>
      </div>
      <div className={`rsMail${weeklyEmail?'':' off'}`} role="group" aria-label="Vista previa del mail del lunes">
        <div className="rsMailMeta"><span><b>De:</b> Rentia</span><span><b>Asunto:</b> Tu semana en Rentia: {money(now.profit)} de ganancia</span></div>
        <div className="rsMailBody">
          <small>Resumen semanal · {week.short}</small>
          <h4>{headline}</h4>
          <p>Hola, estos son los números de tu tienda de la semana pasada, comparados con la anterior.</p>
          <div className="rsMailRows">
            {([['Ganancia real',`${money(now.profit)} · ${mailDelta(now.profit,before.profit)}`],['Facturación',`${money(now.revenue)} · ${mailDelta(now.revenue,before.revenue)}`],['Margen',`${num(marginOf(now))} % · antes ${num(marginOf(before))} %`],['Órdenes',`${now.orders} · ${mailDelta(now.orders,before.orders)}`],['Ticket promedio',`${money(now.revenue/now.orders)} · ${mailDelta(now.revenue/now.orders,before.revenue/before.orders)}`],['Inversión publicitaria',`${money(now.ads)} · ${mailDelta(now.ads,before.ads)}`]] as const).map(([label,value])=><div key={label}><span>{label}</span><b>{value}</b></div>)}
          </div>
          {marginOf(now)<marginOf(before)-3&&<div className="rsMailWarn"><b>Tu margen bajó</b>Revisá en Rentia qué productos o campañas lo explican: costos que subieron, más descuentos o publicidad que no rindió.</div>}
          <span className="rsMailCta">Ver el detalle en Rentia</span>
          <em>Recibís este resumen porque lo activaste en Alertas. Lo podés desactivar cuando quieras desde ahí.</em>
        </div>
      </div>
    </>}

    <small className="pnNote">Vista ilustrativa con datos de ejemplo de una tienda de cosmética: cambiá de semana, mové los umbrales y mirá cómo cambian las alertas y el mail.</small>
  </div>;
}
