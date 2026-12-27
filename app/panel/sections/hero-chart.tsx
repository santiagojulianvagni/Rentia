'use client';

import { useEffect, useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { salesChannelLabel } from '../../../lib/sales-channels';
import { roundParts } from '../../../lib/rounding';
import { deductionBar, hasHeroPlot, heroRange } from '../../../lib/hero-chart-math';
import { comparisonBase, noBaseReason, previousPeriodName, profitChange, relativeChange } from '../../../lib/period-compare';
import { NoBasePill, useTouchScreen } from '../../../components/panel/compare-pill';
import { argentinaToday, ONGOING_LABEL, ONGOING_NOTE } from '../../../lib/chart-series';
import '../area-graficos.css';
import { useMoney, type Dashboard, type TimelinePoint } from '../shared';
import { TaxHeroChip } from '../../../components/panel/tax-notice';

// Gráfico principal del dashboard (estilo glass): la ganancia real en grande, pestañas de período,
// chips por canal y áreas apiladas por canal con degradado. Opción A: las áreas son la ganancia de
// cada canal antes de publicidad y la línea blanca es la ganancia real (después de publicidad y gastos fijos).
// Si algún período da pérdida, la escala baja de cero y esa parte de la línea se pinta en rojo.
type Metric='profit'|'revenue'|'orders';
type Grain='día'|'semana'|'mes';
type Series={key:string;label:string;color:string;points:Map<string,TimelinePoint>};

const COLORS:Record<string,[string,string]>={tiendanube:['#4f8cff','#7aa8ff'],shopify:['#95bf47','#b5d77a'],mercadolibre:['#ffd23f','#ffe27a'],otros:['#a78bfa','#c4b0ff']};
const METRIC_LABEL:Record<Metric,string>={profit:'Ganancia real',revenue:'Facturación',orders:'Órdenes'};
const W=800,H=250,TOP=12,LOSS='#ff6b6b';

// Ganancia de un canal antes de publicidad: a Mercado Libre ya se le restó Product Ads en su serie (adSpend), acá vuelve a sumarse.
const valueOf=(point:TimelinePoint|undefined,metric:Metric)=>!point?0:metric==='profit'?Number(point.profit||0)+Number(point.pendingProfit||0)+Number(point.adSpend||0):metric==='revenue'?Number(point.storeRevenue||0)+Number(point.externalRevenue||0):Number(point.orders||0);
function bucketKey(date:string,grain:Grain) {
  if (grain==='mes') return date.slice(0,7);
  if (grain==='semana') { const day=new Date(`${date}T12:00:00Z`);const monday=new Date(day.getTime()-((day.getUTCDay()+6)%7)*86400000);return monday.toISOString().slice(0,10); }
  return date;
}
function bucketLabel(key:string,grain:Grain) {
  const date=new Date(`${grain==='mes'?`${key}-01`:key}T12:00:00Z`);
  return new Intl.DateTimeFormat('es-AR',grain==='mes'?{month:'short',timeZone:'UTC'}:{day:'numeric',month:'short',timeZone:'UTC'}).format(date).replace('.','');
}
// Curva monótona (Fritsch–Carlson): suave, pero nunca se pasa de los valores reales (los puntos ya vienen en píxeles).
function smooth(points:Array<[number,number]>) {
  const n=points.length;
  if (!n) return '';
  if (n<3) return points.map(([px,py],i)=>`${i?'L':'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const dx=points.slice(1).map((p,i)=>p[0]-points[i][0]);
  const slope=points.slice(1).map((p,i)=>(p[1]-points[i][1])/(dx[i]||1));
  const tangent=points.map((_,i)=>i===0?slope[0]:i===n-1?slope[n-2]:slope[i-1]*slope[i]<=0?0:(slope[i-1]+slope[i])/2);
  for (let i=0;i<n-1;i++) {
    if (slope[i]===0) { tangent[i]=0;tangent[i+1]=0;continue; }
    const a=tangent[i]/slope[i],b=tangent[i+1]/slope[i],h=a*a+b*b;
    if (h>9) { const t=3/Math.sqrt(h);tangent[i]=t*a*slope[i];tangent[i+1]=t*b*slope[i]; }
  }
  let d=`M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i=0;i<n-1;i++) {
    const [x0,y0]=points[i],[x1,y1]=points[i+1],h=dx[i]/3;
    d+=` C${(x0+h).toFixed(1)} ${(y0+tangent[i]*h).toFixed(1)} ${(x1-h).toFixed(1)} ${(y1-tangent[i+1]*h).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return d;
}
const area=(top:Array<[number,number]>,bottom:Array<[number,number]>)=>`${smooth(top)} L${bottom[bottom.length-1][0].toFixed(1)} ${bottom[bottom.length-1][1].toFixed(1)}${smooth(bottom.slice().reverse()).replace(/^M[\d.\s-]*/,' ')} Z`;

export default function HeroChart({dashboard,previousDashboard,days,periodLabel,onPeriodChange,onLoadCosts}:{dashboard:Dashboard|null;previousDashboard:Dashboard|null;days:number;periodLabel:string;onPeriodChange?:(days:number)=>void;onLoadCosts?:()=>void}) {
  const money=useMoney();
  const [metric,setMetric]=useState<Metric>('profit');
  const [grainChoice,setGrainChoice]=useState<Grain|null>(null);
  const [focus,setFocus]=useState<string|null>(null);
  const [hover,setHover]=useState<number|null>(null);
  const [view,setView]=useState<'hoy'|'periodo'>('periodo');
  const [optionsOpen,setOptionsOpen]=useState(false);
  const [now,setNow]=useState<Date|null>(null);
  useEffect(()=>{queueMicrotask(()=>setNow(new Date()));},[]);
  // En el celular no hay mouse: la línea de abajo dice "tocá" (se decide después de montar).
  const touch=useTouchScreen();
  const grain:Grain=grainChoice||(days>=180?'mes':days>45?'semana':'día');
  const format=(value:number)=>metric==='orders'?Math.round(value).toLocaleString('es-AR'):money(value);

  // Series por canal: Tiendanube, Mercado Libre y el resto juntos como "Otros canales".
  const chart=useMemo(()=>{
    const timelines=dashboard?.channelTimelines||{};
    const groups=new Map<string,Series>();
    if (view==='hoy') {
      // Hoy: por hora, con las órdenes del día (ganancia antes de publicidad).
      const today=now?`${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`:'';
      for (const order of dashboard?.orders||[]) {
        const created=new Date(order.source_created_at);
        if (`${created.getFullYear()}-${created.getMonth()}-${created.getDate()}`!==today) continue;
        if (['cancelled','canceled','voided'].includes(String(order.status).toLowerCase())) continue;
        const key=['tiendanube','shopify','mercadolibre'].includes(order.provider)?order.provider:'otros';
        const series=groups.get(key)||{key,label:key==='otros'?'Otros canales':salesChannelLabel(key),color:COLORS[key]?.[0]||COLORS.otros[0],points:new Map()};
        const hour=String(created.getHours()).padStart(2,'0');
        const point=series.points.get(hour)||{date:hour,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0};
        point.orders+=1;point.storeRevenue+=Number(order.total||0);point.profit+=Number(order.profit||0);
        series.points.set(hour,point);groups.set(key,series);
      }
      const hours=Array.from({length:now?now.getHours()+1:24},(_,hour)=>String(hour).padStart(2,'0'));
      // Acumulado: cada hora muestra lo que lleva el día hasta ese momento, así la curva termina en el total.
      for (const series of groups.values()) {
        let running={orders:0,storeRevenue:0,profit:0};
        for (const hour of hours) {
          const point=series.points.get(hour);
          running={orders:running.orders+(point?.orders||0),storeRevenue:running.storeRevenue+(point?.storeRevenue||0),profit:running.profit+(point?.profit||0)};
          series.points.set(hour,{date:hour,externalRevenue:0,adSpend:0,operatingCosts:0,...running});
        }
      }
      return {groups:[...groups.values()],keys:hours,labels:hours.map(hour=>`${Number(hour)} h`),real:null as Map<string,{profit:number;ads:number;fixed:number}>|null};
    }
    for (const [provider,points] of Object.entries(timelines)) {
      const key=['tiendanube','shopify','mercadolibre'].includes(provider)?provider:'otros';
      const series=groups.get(key)||{key,label:key==='otros'?'Otros canales':salesChannelLabel(key),color:COLORS[key]?.[0]||COLORS.otros[0],points:new Map()};
      for (const point of points) {
        const bucket=bucketKey(point.date,grain);
        const current=series.points.get(bucket)||{date:bucket,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0};
        current.orders+=point.orders;current.storeRevenue+=point.storeRevenue;current.externalRevenue+=point.externalRevenue;current.profit+=point.profit;current.pendingProfit=(current.pendingProfit||0)+Number(point.pendingProfit||0);current.adSpend+=Number(point.adSpend||0);
        series.points.set(bucket,current);
      }
      groups.set(key,series);
    }
    const keys=[...new Set((dashboard?.timeline||[]).map(point=>bucketKey(point.date,grain)))].sort();
    // Ganancia real de cada período y lo que ya se le restó: publicidad descontada y gastos fijos.
    const real=new Map<string,{profit:number;ads:number;fixed:number}>();
    for (const point of dashboard?.timeline||[]) { const bucket=bucketKey(point.date,grain),row=real.get(bucket)||{profit:0,ads:0,fixed:0};row.profit+=Number(point.profit||0);row.ads+=Number(point.adsDeducted||0);row.fixed+=Number(point.fixedCosts||0);real.set(bucket,row); }
    return {groups:[...groups.values()].sort((a,b)=>['tiendanube','shopify','mercadolibre','otros'].indexOf(a.key)-['tiendanube','shopify','mercadolibre','otros'].indexOf(b.key)),keys,labels:keys.map(key=>bucketLabel(key,grain)),real};
  },[dashboard,grain,view,now]);

  const {groups,keys,labels,real}=chart;
  const stacks=keys.map(key=>{let sum=0;return groups.map(series=>{sum+=Math.max(0,valueOf(series.points.get(key),metric));return sum;});});
  const realRows=metric==='profit'&&real?keys.map(key=>real.get(key)):[];
  const realValues=realRows.map(row=>row?.profit||0);
  // Con pérdidas la escala baja de cero; las áreas de los canales siguen arrancando en la línea de $ 0.
  const {min,max}=heroRange(stacks.map(stack=>stack[stack.length-1]||0),realRows);
  const x=(index:number)=>keys.length>1?index/(keys.length-1)*W:W/2;
  const y=(value:number)=>H-(Math.max(min,value)-min)/(max-min)*(H-TOP);
  const zero=y(0);
  const base=keys.map((_,index)=>[x(index),zero] as [number,number]);
  const layers=groups.map((series,layer)=>{
    const top=keys.map((_,index)=>[x(index),y(stacks[index][layer]||0)] as [number,number]);
    const bottom=layer?keys.map((_,index)=>[x(index),y(stacks[index][layer-1]||0)] as [number,number]):base;
    return {series,d:keys.length>1?area(top,bottom):''};
  });
  // Hoy todavía no terminó: si el último período (el día, la semana o el mes de hoy) da negativo, es porque ya
  // carga los gastos fijos de todo el día mientras las ventas siguen entrando. Va punteado, sin rojo, "en curso".
  const lastKey=keys[keys.length-1];
  const live=view==='periodo'&&now&&realValues.length>1&&lastKey===bucketKey(argentinaToday(now.getTime()),grain)&&realValues[realValues.length-1]<0?realValues.length-1:-1;
  const closedLoss=realValues.some((value,index)=>value<0&&index!==live);
  const realPath=realValues.length>1?smooth((live>0?realValues.slice(0,live):realValues).map((value,index)=>[x(index),y(value)])):'';
  // Con un solo día no hay curva: se dibuja una barra con los colores de cada canal.
  const single=keys.length===1;
  const plotted=hasHeroPlot(keys.length,single?(stacks[0]?.[groups.length-1]||0)>0:layers.some(layer=>layer.d),realValues);
  const bar=hover!==null?deductionBar(realRows[hover]):null;
  const totals=groups.map(series=>({series,total:view==='hoy'?valueOf(series.points.get(keys[keys.length-1]),metric):keys.reduce((sum,key)=>sum+valueOf(series.points.get(key),metric),0)}));

  // Número grande y comparación con el período anterior.
  const metrics=dashboard?.metrics,previous=previousDashboard?.metrics;
  const todayTotal=totals.reduce((sum,row)=>sum+row.total,0);
  const big=view==='hoy'?todayTotal:metric==='profit'?Number(metrics?.profit||0):metric==='revenue'?Number(metrics?.totalRevenue||0):Number(metrics?.totalOrders||0);
  const before=metric==='profit'?Number(previous?.profit||0):metric==='revenue'?Number(previous?.totalRevenue||0):Number(previous?.totalOrders||0);
  // Misma regla que las tarjetas: con menos de 5 ventas en el período anterior no se compara. La ganancia,
  // si alguno de los dos períodos dio pérdida (o el porcentaje es enorme), se compara en pesos.
  const compareBase=comparisonBase(previous);
  const change=view!=='periodo'?null:metric==='profit'?profitChange(big,previous?before:undefined,compareBase):relativeChange(big,previous?before:undefined,compareBase);
  // "El período anterior (22 oct al 20 nov)": el globo de la pastilla nombra las fechas.
  const previousName=previousPeriodName(previousDashboard?.period);
  const previousSales=previous?`${Number(previous.totalOrders||0).toLocaleString('es-AR')} ${Number(previous.totalOrders||0)===1?'venta':'ventas'}`:'';
  const deltaPill=!change?null:change.kind==='porcentaje'?<span className={`p-heroDelta ${change.value<0?'p-down':''}`}>{change.value<0?'▼':'▲'} {Math.abs(change.value).toFixed(1).replace('.',',')} %</span>
    :change.kind==='pesos'&&Math.round(change.diff)!==0?<span className={`p-heroDelta ${change.diff<0?'p-down':''}`}>{change.diff<0?'▼':'▲'} {format(Math.abs(change.diff))}</span>
    :change.kind==='sin-base'?<NoBasePill previous={previous} who={previousName}/>:null;
  const deltaNote=view==='hoy'?'antes de publicidad · acumulado del día':!change||change.kind==='sin-anterior'?' '
    :change.kind==='sin-base'?`${noBaseReason(previous).replace(/^./,char=>char.toLowerCase()).replace(/\.$/,'')} · ${touch?'tocá para ver por qué':'pasá el mouse para ver por qué'}`
    :change.kind==='muy-grande'?'sin base de comparación con el período anterior'
    :change.kind==='pesos'&&Math.round(change.diff)===0?`igual que el período anterior (${previousSales})`:`frente al período anterior (${previousSales})`;
  // Ventas sin el costo de sus productos: el número grande todavía no es la ganancia real, y se dice ahí mismo.
  const productCosts=dashboard?.quality?.dimensions?.products;
  const costsPending=view==='periodo'&&metric==='profit'&&productCosts&&productCosts.missing>0&&productCosts.missing/Math.max(1,productCosts.total)>=.1?productCosts:null;
  const tabs:[string,string,number|null][]=[['hoy','Hoy',null],['7','7 días',7],['30','30 días',30],['365','12 meses',365]];
  const activeTab=view==='hoy'?'hoy':String(days);
  const labelEvery=Math.max(1,Math.ceil(labels.length/7));
  // La cuenta del período en pesos enteros, para que cierre a mano: canales (+ otros ajustes) = antes de publicidad,
  // y antes de publicidad − publicidad − gastos fijos = ganancia real (el valor de la línea blanca).
  function accountFor(row:{profit:number;ads:number;fixed:number}|undefined,index:number) {
    if (!row) return null;
    const values=groups.map(series=>valueOf(series.points.get(keys[index]),metric));
    const result=Math.round(row.profit),ads=Math.round(row.ads),fixed=Math.round(row.fixed),before=result+ads+fixed;
    const gap=row.profit+row.ads+row.fixed-values.reduce((sum,value)=>sum+value,0);
    // Ventas sin costos cargados, ventas sin canal o ajustes que suman en la línea pero no en los colores.
    if (Math.abs(gap)>1) { const channels=values.map(value=>Math.round(value));return {channels,other:before-channels.reduce((sum,value)=>sum+value,0),before,ads,fixed,result}; }
    const channels=roundParts(values,before),rest=before-channels.reduce((sum,value)=>sum+value,0);
    if (rest&&channels.length) { const biggest=channels.reduce((best,value,at)=>Math.abs(value)>Math.abs(channels[best])?at:best,0);channels[biggest]+=rest; }
    // Sin canales (período sin ventas), el $ 1 del redondeo va a "Otros ajustes" para que la cuenta cierre igual.
    return {channels,other:channels.length?0:rest,before,ads,fixed,result};
  }
  const hovered=hover!==null&&keys[hover]?{label:labels[hover],rows:groups.map(series=>({series,value:valueOf(series.points.get(keys[hover]),metric)})),account:metric==='profit'&&real?accountFor(real.get(keys[hover]),hover):null}:null;

  return <div className="p-card p-span2 p-reveal p-heroChart">
    <div className="p-heroHead">
      <div>
        <span className="p-heroLabel">{view==='hoy'?`${METRIC_LABEL[metric]==='Ganancia real'?'Ganancia':METRIC_LABEL[metric]} de hoy`:`${costsPending?'Ganancia provisoria':METRIC_LABEL[metric]} · ${periodLabel.toLowerCase()}`}</span>
        <div className="p-heroValue"><b className={`p-mono ${Math.round(big)<0?'p-cmp-heroLoss':costsPending?'p-heroPending':''}`}>{format(big)}</b>{deltaPill}{metric==='profit'&&view!=='hoy'&&dashboard?<TaxHeroChip setup={dashboard.taxSetup} profit={dashboard.metrics.profit} money={money}/>:null}</div>
        {costsPending&&<p className="p-heroPendingNote">{costsPending.missing===costsPending.total?'Falta cargar el costo de tus productos: la ganancia real va a ser menor.':costsPending.missing===1?`A 1 de tus ${costsPending.total.toLocaleString('es-AR')} ventas le falta el costo de los productos: la ganancia real va a ser menor.`:`A ${costsPending.missing.toLocaleString('es-AR')} de tus ${costsPending.total.toLocaleString('es-AR')} ventas les falta el costo de los productos: la ganancia real va a ser menor.`}{onLoadCosts&&<> <button type="button" className="p-linkBtn" onClick={onLoadCosts}>Cargar costos</button></>}</p>}
        <span className="p-sub">{view==='periodo'&&metric!=='orders'&&metrics?<><span>{`${Number(metrics.totalOrders||0).toLocaleString('es-AR')} ${Number(metrics.totalOrders||0)===1?'orden':'órdenes'}`}</span>{deltaNote.trim()?' · ':''}</>:null}<span>{deltaNote}</span></span>
      </div>
      <div className="p-heroTools">
        <div className="p-heroTabs" role="group" aria-label="Período del gráfico">{tabs.map(([id,label,value])=><button type="button" key={id} className={activeTab===id?'p-on':''} onClick={()=>{setHover(null);if(value===null){setView('hoy');return;}setView('periodo');if(value!==days)onPeriodChange?.(value);}}>{label}</button>)}</div>
        <div className="p-heroOptionsWrap">
          <button type="button" className="p-iconBtn" aria-label="Opciones del gráfico" aria-expanded={optionsOpen} onClick={()=>setOptionsOpen(open=>!open)}><SlidersHorizontal className="p-i" aria-hidden="true"/></button>
          {optionsOpen&&<div className="p-heroOptions" role="dialog" aria-label="Opciones del gráfico">
            <small>Qué mostrar</small>
            <div className="p-heroSeg">{(['profit','revenue','orders'] as Metric[]).map(item=><button type="button" key={item} className={metric===item?'p-on':''} onClick={()=>setMetric(item)}>{item==='profit'?'Ganancia':METRIC_LABEL[item]}</button>)}</div>
            {view==='periodo'&&<><small>Agrupar por</small><div className="p-heroSeg">{(['día','semana','mes'] as Grain[]).map(item=><button type="button" key={item} className={grain===item?'p-on':''} onClick={()=>setGrainChoice(item)}>{item[0].toUpperCase()+item.slice(1)}</button>)}</div></>}
          </div>}
        </div>
      </div>
    </div>
    <div className="p-heroChips">{totals.map(({series,total})=><button type="button" key={series.key} className={`p-heroChip ${focus&&focus!==series.key?'p-dim':''} ${focus===series.key?'p-on':''}`} onClick={()=>setFocus(current=>current===series.key?null:series.key)} aria-pressed={focus===series.key}><i style={{background:series.color}}/>{series.label}<b className="p-mono">{format(total)}</b></button>)}
      {metric==='profit'&&view==='periodo'&&<span className="p-heroLegend"><span><i className="p-heroLegendArea"/>Color: lo que dejan las ventas antes de publicidad y gastos fijos</span><span><i className="p-heroLegendLine"/>Línea: lo que te queda (ganancia real)</span></span>}
    </div>
    <div className="p-heroPlot" onMouseLeave={()=>setHover(null)}>
      {plotted?<svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${METRIC_LABEL[metric]} por canal`}>
        <defs>{groups.map(series=><linearGradient key={series.key} id={`p-hero-${series.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={series.color} stopOpacity=".9"/><stop offset="1" stopColor={series.color} stopOpacity=".38"/></linearGradient>)}{min<0&&<clipPath id="p-hero-below"><rect x="0" y={zero} width={W} height={H-zero}/></clipPath>}</defs>
        {min<0&&closedLoss&&<rect x="0" y={zero} width={W} height={H-zero} fill="rgba(255,107,107,.06)"/>}
        {[0.25,0.5,0.75].map(level=><line key={level} x1="0" x2={W} y1={H-level*(H-TOP)} y2={H-level*(H-TOP)} stroke="rgba(255,255,255,.07)"/>)}
        {layers.slice().reverse().map(({series,d})=><path key={series.key} d={d} fill={`url(#p-hero-${series.key})`} opacity={focus&&focus!==series.key?.18:1} style={{transition:'opacity .3s'}}/>)}
        {single&&layers.slice().reverse().map(({series},at)=>{const layer=layers.length-1-at,top=y(stacks[0][layer]||0),bottom=layer?y(stacks[0][layer-1]||0):zero;return <rect key={series.key} x={W/2-50} y={top} width="100" height={Math.max(0,bottom-top)} fill={`url(#p-hero-${series.key})`} opacity={focus&&focus!==series.key?.18:1}/>;})}
        {single&&metric==='profit'&&realValues[0]!==0&&<line x1={W/2-70} x2={W/2+70} y1={y(realValues[0])} y2={y(realValues[0])} stroke={realValues[0]<0?LOSS:'rgba(255,255,255,.85)'} strokeWidth="2" vectorEffect="non-scaling-stroke"/>}
        {min<0&&<line x1="0" x2={W} y1={zero} y2={zero} stroke="rgba(255,255,255,.35)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>}
        {realPath&&<path d={realPath} fill="none" stroke="rgba(255,255,255,.85)" strokeWidth="2" strokeDasharray="1 0" vectorEffect="non-scaling-stroke"/>}
        {realPath&&min<0&&closedLoss&&<path d={realPath} fill="none" stroke={LOSS} strokeWidth="2.4" vectorEffect="non-scaling-stroke" clipPath="url(#p-hero-below)"/>}
        {live>0&&<line x1={x(live-1)} y1={y(realValues[live-1])} x2={x(live)} y2={y(realValues[live])} stroke="rgba(255,255,255,.7)" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke"/>}
        {hover!==null&&<line x1={x(hover)} x2={x(hover)} y1={TOP} y2={H} stroke="rgba(255,255,255,.35)" vectorEffect="non-scaling-stroke"/>}
        {/* Raya amarilla: lo que se llevan la publicidad y los gastos fijos, desde la línea hacia arriba. */}
        {hover!==null&&bar&&<line x1={x(hover)} x2={x(hover)} y1={y(bar.to)} y2={y(bar.from)} stroke="#F5C451" strokeWidth="3" vectorEffect="non-scaling-stroke"/>}
        {keys.map((key,index)=><rect key={key} x={x(index)-W/keys.length/2} y="0" width={W/keys.length} height={H} fill="transparent" onMouseEnter={()=>setHover(index)}/>)}
      </svg>:<div className="p-empty">{view==='hoy'?'Todavía no hay ventas hoy.':'Todavía no hay datos para este período.'}</div>}
      {min<0&&plotted&&<span className="p-heroZero p-mono" style={{top:`${zero/H*100}%`}}>{money(0)}</span>}
      {/* El detalle se abre hacia el lado con más lugar: en el celular nunca se sale de la tarjeta. */}
      {hovered&&(()=>{const at=single?50:hover!/Math.max(1,keys.length-1)*100,account=hovered.account;return <div className={`p-heroTip ${account?'p-heroTipAccount':''}`} style={at>50?{right:`calc(${100-at}% + 8px)`}:{left:`calc(${at}% + 8px)`}}>
        <b>{hovered.label}{hover===live?<span className="p-gc-liveTag">{ONGOING_LABEL[grain]}</span>:null}</b>
        {hovered.rows.map((row,index)=><span key={row.series.key}><i style={{background:row.series.color}}/>{row.series.label}<b className="p-mono">{account?money(account.channels[index]):format(row.value)}</b></span>)}
        {account&&<>
          {account.other!==0&&<span className="p-heroTipOther"><i/>Otros ajustes<b className="p-mono">{money(account.other)}</b></span>}
          <span className="p-heroTipSum">Antes de publicidad<b className="p-mono">{money(account.before)}</b></span>
          <span className="p-heroTipMinus">− Publicidad<b className="p-mono">{money(-account.ads)}</b></span>
          <span className="p-heroTipMinus">− Gastos fijos<b className="p-mono">{money(-account.fixed)}</b></span>
          {hover===live?<><span className="p-heroTipReal p-gc-heroLive"><i/>Hasta ahora<b className="p-mono">{money(account.result)}</b></span><small className="p-gc-heroLiveNote">{ONGOING_NOTE}</small></>
          :<span className={`p-heroTipReal ${account.result<0?'p-heroTipLoss':''}`}><i/>{account.result<0?grain==='mes'?'Pérdida del mes':'Pérdida':'Ganancia real'}<b className="p-mono">{money(account.result)}</b></span>}
        </>}
      </div>;})()}
    </div>
    <div className="p-heroAxis p-mono" aria-hidden="true">{labels.map((label,index)=>{const last=index===labels.length-1;if(!(last||(index%labelEvery===0&&labels.length-1-index>=labelEvery/2)))return null;const left=labels.length>1?index/(labels.length-1)*100:50;const alt=!last&&index>0&&(index/labelEvery)%2===1;return <span key={`${label}-${index}`} className={alt?'p-heroAxisAlt':undefined} style={{left:`${left}%`,transform:`translateX(${index===0?0:last?-100:-50}%)`}}>{label}</span>;})}</div>
  </div>;
}
