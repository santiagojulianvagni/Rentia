'use client';

// Pantalla que se puede tocar de la página "Resumen semanal y alertas". Datos ilustrativos.
// Sigue al panel: Resumen semanal (components/panel/weekly-summary.tsx), Acciones (actions-center.tsx, con los
// límites de alert-settings.tsx y lib/alerts.ts, siempre sobre 30 días) y el mail de los lunes (lib/email/templates.ts).
import './resumen-semanal-y-alertas.css';
import { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react';

type Totals={revenue:number;orders:number;profit:number;ads:number};
type Week={label:string;short:string;now:Totals;before:Totals;days:[string,number][];products:[string,number,number][];campaigns:[string,string,'gana'|'pierde',number][];fixed:number;ongoing?:boolean;hurt:string};

// La semana más reciente primero. "before" es la semana anterior a cada una; en la semana en curso, sus mismos días.
const WEEKS:Week[]=[
  {label:'14 al 16 de diciembre',short:'14 dic al 16 dic',ongoing:true,fixed:420000,now:{revenue:3460000,orders:73,profit:640000,ads:590000},before:{revenue:3120000,orders:66,profit:540000,ads:560000},
    days:[['lun 14',1180000],['mar 15',1240000],['mié 16',1040000]],
    products:[['Crema niacinamida',19,217930],['Sérum vitamina C',17,206040],['Protector solar FPS 50',40,92400]],
    campaigns:[['Sérum · Advantage+','Meta','gana',121000],['Remarketing carrito','Meta','pierde',-58000]],
    hurt:'Venís mejor que la semana pasada'},
  {label:'7 al 13 de diciembre',fixed:980000,short:'7 dic al 13 dic',now:{revenue:7420000,orders:158,profit:1290000,ads:1310000},before:{revenue:6890000,orders:149,profit:1470000,ads:1120000},
    days:[['lun 7',1020000],['mar 8',1110000],['mié 9',990000],['jue 10',1480000],['vie 11',1150000],['sáb 12',860000],['dom 13',810000]],
    products:[['Sérum vitamina C',41,496920],['Crema niacinamida',38,435860],['Protector solar FPS 50',96,221760]],
    campaigns:[['Remarketing carrito','Meta','pierde',-182000],['Sérum · Advantage+','Meta','gana',264000],['Búsqueda de marca','Google','gana',118000]],
    hurt:'Vendiste más, pero ganaste menos'},
  {label:'30 de noviembre al 6 de diciembre',fixed:980000,short:'30 nov al 6 dic',now:{revenue:6890000,orders:149,profit:1470000,ads:1120000},before:{revenue:8960000,orders:201,profit:1610000,ads:1690000},
    days:[['lun 30',1090000],['mar 1',1240000],['mié 2',1050000],['jue 3',980000],['vie 4',1010000],['sáb 5',780000],['dom 6',740000]],
    products:[['Crema niacinamida',40,458800],['Sérum vitamina C',35,424200],['Protector solar FPS 50',88,203280]],
    campaigns:[['Sérum · Advantage+','Meta','gana',231000],['Búsqueda de marca','Google','gana',96000]],
    hurt:'Después del Black Friday vendiste menos, pero con mejor margen'},
  {label:'23 al 29 de noviembre',fixed:980000,short:'23 nov al 29 nov',now:{revenue:8960000,orders:201,profit:1610000,ads:1690000},before:{revenue:6540000,orders:141,profit:1350000,ads:1050000},
    days:[['lun 23',880000],['mar 24',910000],['mié 25',940000],['jue 26',1020000],['vie 27',2310000],['sáb 28',1610000],['dom 29',1290000]],
    products:[['Sérum vitamina C',62,751440],['Crema niacinamida',51,584970],['Protector solar FPS 50',120,277200]],
    campaigns:[['Remarketing carrito','Meta','pierde',-64000],['Black Friday · Catálogo','Meta','gana',402000],['Videos de rutina','TikTok','gana',88000]],
    hurt:'En la semana del Black Friday las ventas subieron más que la ganancia'},
];

// A dónde se fue la plata: lo que no es publicidad, gastos fijos ni ganancia son costos de las ventas.
const COSTS:[string,number][]=[['Costo de los productos',.58],['Envíos',.14],['Comisiones',.16],['Impuestos',.12]];
function account({now,fixed}:Week):[string,number][] {
  const costs=now.revenue-now.profit-now.ads-fixed;
  return [...COSTS.map(([name,share]):[string,number]=>[name,costs*share]),['Anuncios',now.ads],['Gastos fijos',fixed]];
}

// Acciones mira siempre los últimos 30 días contra los 30 anteriores.
const MONTH={margin:17.2,previous:20.7};
type Alert={id:string;kind:'r'|'a'|'p';title:string;detail:string;action:string;amount?:[string,string]};
const FIXED_ALERTS:Alert[]=[
  {id:'dispatch',kind:'r',title:'1 venta de Mercado Libre atrasada para despachar',detail:'Ya pasó el plazo que dio Mercado Libre. Despachala cuanto antes: cada demora cuenta para tu reputación.',action:'Ver despachos'},
  {id:'costs',kind:'r',title:'4 SKU sin costo',detail:'La ganancia de las órdenes con estos productos puede estar sobreestimada.',action:'Completar costos'},
  {id:'campaigns',kind:'r',title:'1 campaña activa pierde plata',detail:'Remarketing carrito perdió $\u00a0182.000 estimados. Bajale el presupuesto en Meta o cambiá el anuncio.',action:'Ver la campaña',amount:['$\u00a0182.000','perdidos']},
  {id:'stock',kind:'a',title:'2 productos para pedir ya',detail:'Protector solar FPS 50: te quedan 58 unidades, para unos 6 días, y tarda 15 en llegarte.',action:'Ver qué pedir'},
  {id:'import',kind:'a',title:'Mañana vence el saldo de Envases China: US$\u00a03.200',detail:'Tenelo en cuenta en tu plata disponible. Cuando lo pagues, marcalo como pagado.',action:'Ver importaciones'},
  {id:'carts',kind:'a',title:'6 carritos nuevos para escribirles',detail:'Dejaron sus datos y no pagaron en las últimas 48 horas. Cuanto antes les escribas, más chances de que compren.',action:'Escribirles',amount:['$\u00a0214.500','en esos carritos']},
];
// "Para ganar más": no son urgentes y no suman al número de la campana.
const BETTER:Alert[]=[
  {id:'dead',kind:'p',title:'3 productos con stock no se venden',detail:'No vendieron nada en los últimos 30 días. El que más plata tiene parada es Agua micelar 400 ml.',action:'Ver esos productos',amount:['$\u00a0412.000','de costo parado']},
  {id:'scale',kind:'p',title:'Subile presupuesto a «Reel · Rutina de noche»',detail:'Gana bien por encima de lo que necesitás para no perder plata.',action:'Ver creativos'},
];
const CHIP={r:'Urgente',a:'Para revisar',p:'Oportunidad'} as const;

const money=(value:number)=>`${value<0?'−\u00a0':''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const num=(value:number)=>value.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1});
const change=(now:number,before:number)=>before?(now-before)/Math.abs(before)*100:0;
const signed=(value:number,unit=' %')=>`${value>0?'+':value<0?'−':''}${unit===' puntos'?num(Math.abs(value)):Math.abs(Math.round(value))}${unit}`;
const marginOf=(totals:Totals)=>totals.profit/totals.revenue*100;
const mailDelta=(now:number,before:number)=>{const value=Math.round((now/before-1)*100);return `${value>0?'▲ +':value<0?'▼ ':''}${value} %`;};

function Kpis({week}:{week:Week}) {
  const {now,before}=week,marginDelta=marginOf(now)-marginOf(before);
  const items:[string,string,number,string,boolean?][]=[
    ['Facturación',money(now.revenue),change(now.revenue,before.revenue),' %'],
    ['Ganancia',money(now.profit),change(now.profit,before.profit),' %'],
    ['Margen real',`${num(marginOf(now))} %`,marginDelta,' puntos'],
    ['Órdenes',now.orders.toLocaleString('es-AR'),change(now.orders,before.orders),' %'],
    ['Inversión publicitaria',money(now.ads),change(now.ads,before.ads),' %',true],
    ['Ticket promedio',money(now.revenue/now.orders),change(now.revenue/now.orders,before.revenue/before.orders),' %'],
  ];
  return <><div className="rsKpis">{items.map(([label,value,delta,unit,inverse])=>{
    const tone=Math.abs(delta)<(unit===' puntos'?.5:1)?'p':inverse?(delta>0?'a':'g'):delta>0?'g':'r';
    return <div key={label} className={`rsKpi${label==='Ganancia'?' hero':''}`}><small>{label}</small><b>{value}</b><i className={`pnState ${tone}`}>{signed(delta,unit)}</i></div>;
  })}</div><small className="rsCaption">Cambios frente a {week.ongoing?'los mismos días de la semana anterior':'la semana anterior'}. La ganancia y el margen son reales: después de productos, envíos, comisiones, publicidad y gastos fijos.</small></>;
}

export default function WeeklyAlertsDemo() {
  const [tab,setTab]=useState<'semana'|'acciones'|'mail'>('semana');
  const [picked,setOffset]=useState(1);
  const [day,setDay]=useState<string|null>(null);
  const [marginMin,setMarginMin]=useState(10);
  const [marginDrop,setMarginDrop]=useState(5);
  const [saved,setSaved]=useState<Record<string,string>>({});
  const [weeklyEmail,setWeeklyEmail]=useState(true);
  const [urgentEmail,setUrgentEmail]=useState(false);
  // El mail de los lunes es siempre de una semana completa.
  const first=tab==='mail'?1:0,offset=Math.max(first,picked),week=WEEKS[offset],than=week.ongoing?'los mismos días de la semana anterior':'la semana anterior';

  const story=useMemo(()=>{
    const {now,before}=week;
    const best=week.days.reduce((top,item)=>item[1]>top[1]?item:top);
    const losing=week.campaigns.find(item=>item[2]==='pierde'),winning=week.campaigns.find(item=>item[2]==='gana');
    return {best,lines:[
      `Vendiste ${money(now.revenue)} en ${now.orders} órdenes (${signed(change(now.revenue,before.revenue))} frente a ${week.ongoing?'los mismos días de la semana anterior':'la semana anterior'}) y te quedó una ganancia de ${money(now.profit)}, un margen de ${num(marginOf(now))} %.`,
      `Tu mejor día fue el ${best[0]}, con ${money(best[1])}.`,
      `El producto que más ganancia dejó fue ${week.products[0][0]}: ${money(week.products[0][2])} antes de publicidad.`,
      losing?`Ojo: la campaña ${losing[0]} perdió ${money(Math.abs(losing[3]))} estimados.`:winning?`La campaña ${winning[0]} dejó ${money(winning[3])} de ganancia estimada.`:'',
    ].filter(Boolean)};
  },[week]);

  // Mismas reglas que el panel, con los límites que elige la tienda.
  const alerts=useMemo(()=>{
    const {margin,previous}=MONTH,drop=previous-margin,list=[...FIXED_ALERTS];
    if(margin<marginMin)list.push({id:'margin-low',kind:'a',title:`Margen real de ${num(margin)} %`,detail:`Está por debajo del mínimo que configuraste (${marginMin} %). Es después de productos, envíos, comisiones, publicidad y gastos fijos.`,action:'Ver desglose'});
    if(drop>=marginDrop)list.push({id:'margin-drop',kind:'a',title:`El margen real bajó ${num(drop)} puntos`,detail:`Pasó de ${num(previous)} % a ${num(margin)} % respecto del período anterior.`,action:'Ver desglose'});
    return list.sort((a,b)=>(a.kind==='r'?0:1)-(b.kind==='r'?0:1));
  },[marginMin,marginDrop]);
  const toSolve=alerts.filter(alert=>!saved[alert.id]),toWin=BETTER.filter(alert=>!saved[alert.id]),savedCount=Object.keys(saved).length;
  const total=toSolve.length;

  const {now,before}=week;
  const headline=now.profit>before.profit?'Ganaste más que la semana anterior':now.revenue>before.revenue?'Vendiste más que la semana anterior':'Así le fue a tu tienda esta semana';
  const revenueChange=change(now.revenue,before.revenue),profitChange=change(now.profit,before.profit),marginDelta=marginOf(now)-marginOf(before);
  const losing=week.campaigns.find(item=>item[2]==='pierde');
  const selectedDay=week.days.find(item=>item[0]===day)||story.best;
  const maxDay=Math.max(...week.days.map(item=>item[1]));

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Resumen y acciones</b><span>{tab==='acciones'?'Siempre los últimos 30 días':week.ongoing?'Esta semana, hasta hoy':`Semana del ${week.label}`}</span>
      <div className="pnSeg rsSeg" role="group" aria-label="Qué ver">
        {([['semana','Resumen semanal'],['acciones','Acciones'],['mail','Mails']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} aria-label={id==='acciones'&&total>0?`${label}: ${total} para resolver`:undefined} className={tab===id?'on':''} onClick={()=>setTab(id)}>{label}{id==='acciones'&&total>0&&<em aria-hidden="true">{total}</em>}</button>)}
      </div>
    </div>

    {tab!=='acciones'&&<div className="rsWeek">
      {tab==='semana'&&<div className="pnSeg" role="group" aria-label="Qué semana">{['Esta semana','Semana pasada'].map((label,index)=><button type="button" key={label} className={offset===index?'on':''} aria-pressed={offset===index} onClick={()=>{setOffset(index);setDay(null);}}>{label}</button>)}</div>}
      <button type="button" onClick={()=>{setOffset(Math.min(WEEKS.length-1,offset+1));setDay(null);}} disabled={offset===WEEKS.length-1} aria-label="Semana anterior"><ChevronLeft aria-hidden="true"/></button>
      <button type="button" onClick={()=>{setOffset(Math.max(first,offset-1));setDay(null);}} disabled={offset===first} aria-label="Semana siguiente"><ChevronRight aria-hidden="true"/></button>
      <span>{week.ongoing?<><b>Lunes a hoy</b>, contra los mismos días de la semana anterior</>:<>Semana del <b>{week.label}</b></>}</span>
    </div>}

    {tab==='semana'&&<>
      <p className="pnHurt"><b>{week.hurt}:</b> ventas {signed(revenueChange)} y ganancia {signed(profitChange)} frente a {than}; el margen real {marginDelta<0?'bajó':'subió'} {num(Math.abs(marginDelta))} puntos.{losing?` La campaña ${losing[0]} perdió ${money(Math.abs(losing[3]))}.`:''}</p>
      <div className="rsStory"><b>En pocas palabras</b>{story.lines.map(line=><p key={line}>{line}</p>)}</div>
      <Kpis week={week}/>
      <div className="rsBox rsGone"><b>A dónde se fue la plata</b>
        <div className="rsStep all"><span>Vendiste</span><i style={{width:'100%'}}/><b>{money(now.revenue)}</b></div>
        {account(week).map(([label,amount])=><div className="rsStep" key={label}><span>{label}</span><i style={{width:`${amount/now.revenue*100}%`}}/><b>{money(-amount)}</b></div>)}
        <div className="rsStep left"><span>Te quedó</span><i style={{width:`${now.profit/now.revenue*100}%`}}/><b>{money(now.profit)}</b></div>
        <small className="rsCaption" style={{margin:'8px 0 0'}}>De cada $&nbsp;100 que vendiste, te quedaron $&nbsp;{Math.round(marginOf(now))}.</small>
      </div>
      <div className="rsCols">
        <div className="rsBox"><b>Día por día · facturación</b>
          <div className="rsDays">{week.days.map(([label,value])=><button type="button" key={label} className={selectedDay[0]===label?'on':''} aria-pressed={selectedDay[0]===label} aria-label={`${label}: ${money(value)}`} onClick={()=>setDay(label)}><i style={{height:`${Math.max(6,value/maxDay*100)}%`}}/>{label}</button>)}</div>
          <p className="rsDayNote">{selectedDay[0]===story.best[0]?'Mejor día: ':''}{selectedDay[0]}, <b>{money(selectedDay[1])}</b>. Tocá otro día para ver cuánto vendiste.</p>
        </div>
        <div className="rsBox"><b>Productos que más ganancia dejaron</b>
          <ol className="rsList">{week.products.map(([name,units,profit])=><li key={name}><span>{name}</span><small>{units} u.</small><b>{money(profit)}</b></li>)}</ol>
          <small className="rsCaption" style={{margin:'4px 0 0'}}>Antes de publicidad.</small>
          <div className="rsSub"><b>Campañas de la semana</b>
            <ul className="rsList">{week.campaigns.map(([name,platform,verdict,profit])=><li key={name}><span>{name} <small>· {platform}</small></span><i className={`pnState ${verdict==='gana'?'g':'r'}`}>{verdict==='gana'?'Rentable':'Pierde plata'}</i><b className={profit<0?'neg':''}>{money(profit)}</b></li>)}</ul>
          </div>
        </div>
      </div>
    </>}

    {tab==='acciones'&&<>
      {([['Para resolver','Lo más urgente primero, y después lo que más plata mueve.',toSolve],['Para ganar más','No son urgentes: es plata quieta o números que faltan.',toWin]] as const).map(([title,hint,list])=><div key={title}>
        <div className="rsAlertsHead"><span><b>{title}</b> · {hint}</span></div>
        <div className="rsAlerts">{list.length?list.map(alert=><div key={alert.id} className={`rsAlert ${alert.kind}`}>
          <div><span className="rsAlertTop"><i className={`pnState ${alert.kind}`}>{CHIP[alert.kind]}</i><b>{alert.title}</b></span><small>{alert.detail}</small><span className="rsGo">{alert.action}<ArrowRight aria-hidden="true"/></span></div>
          {alert.amount&&<div className="rsAmount"><b>{alert.amount[0]}</b><small>{alert.amount[1]}</small></div>}
          <div className="rsMarks">{([['Ya lo hice',Check],['Recordámelo en 7 días',Clock3]] as const).map(([label,Icon])=><button type="button" key={label} aria-label={`${label}: ${alert.title}`} onClick={()=>setSaved(current=>({...current,[alert.id]:label}))}><Icon aria-hidden="true"/>{label}</button>)}</div>
        </div>):<div className="rsEmpty">No te queda nada acá. Lo que guardaste vuelve solo si empeora.</div>}</div>
      </div>)}
      {savedCount>0&&<p className="rsAlertsHead"><span>{savedCount===1?'1 guardada':`${savedCount} guardadas`}</span><button type="button" className="rsLink" onClick={()=>setSaved({})}>Volver a mostrar</button></p>}
      <div className="rsSliders"><b>Cuándo avisarte · movelos y mirá qué aparece arriba</b>
        <label><span>Margen mínimo<b>{marginMin} %</b></span><input type="range" min={0} max={30} value={marginMin} onChange={event=>setMarginMin(Number(event.target.value))} style={{'--fill':`${marginMin/30*100}%`} as React.CSSProperties}/><small>Tu margen de 30 días es {num(MONTH.margin)} %.</small></label>
        <label><span>Caída de margen<b>{marginDrop} pts</b></span><input type="range" min={1} max={10} value={marginDrop} onChange={event=>setMarginDrop(Number(event.target.value))} style={{'--fill':`${(marginDrop-1)/9*100}%`} as React.CSSProperties}/><small>En los 30 días anteriores era {num(MONTH.previous)} %.</small></label>
      </div>
    </>}

    {tab==='mail'&&<>
      <div className="rsToggle">
        <label><input type="checkbox" checked={weeklyEmail} onChange={event=>setWeeklyEmail(event.target.checked)}/>Recibir el resumen semanal cada lunes</label>
        <span>{weeklyEmail?'Prendido: te llega a vos y a quien elijas de tu equipo.':'Apagado: el resumen sigue en el panel.'}</span>
      </div>
      <div className="rsToggle" style={{marginTop:0}}>
        <label><input type="checkbox" checked={urgentEmail} onChange={event=>setUrgentEmail(event.target.checked)}/>Avisarme por mail cuando aparezca algo urgente</label>
        <span>{urgentEmail?'Prendido: como mucho uno por día, a la mañana, y solo si hay algo nuevo.':'Apagado: lo urgente lo ves en la campana del panel.'}</span>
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

    <small className="pnNote">Vista ilustrativa con datos de ejemplo de una tienda de cosmética: cambiá de semana, marcá algo como hecho o mové los límites.</small>
  </div>;
}
