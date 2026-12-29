'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { cartProfit, cartNumbers, type CartChannel, type CartProduct } from '../../lib/cart-profit';
import { compactMoney, fillDays, groupDays, unitForDays, type ChartPeriod, type ChartUnit } from '../../lib/chart-series';
import { argentinaDay } from '../../lib/local-date';
import type { CartMessages } from '../../lib/cart-messages';
import type { CartsView } from '../../server/carts-view';
import CartList, { type OpenCart, type Via } from './cart-list';
import CartMessage, { oldMessages } from './cart-message';
import RpChart from './rp-chart';
import { useSeesProfit } from '../../app/panel/shared';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-carritos.css';

type Summary=CartsView&{period?:ChartPeriod};
type DayRow=CartsView['daily'][number];
const dayLabel=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'2-digit',month:'short',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
const longDate=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
const longDayLabel=(value:string)=>new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
const monthLabel=(value:string,long:boolean)=>new Intl.DateTimeFormat('es-AR',long?{month:'long',year:'numeric',timeZone:'UTC'}:{month:'short',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
const CART_UNIT:Record<ChartUnit,{that:string;That:string}>={'día':{that:'ese día',That:'Ese día'},semana:{that:'esa semana',That:'Esa semana'},mes:{that:'ese mes',That:'Ese mes'}};
// Gráfico con todos los días del período (los días sin carritos, en cero); con más de un mes, por semana o por mes.
function cartChart(daily:DayRow[],period:ChartPeriod|undefined) {
  const days=fillDays(daily,period,date=>({date,carts:0,value:0,recoveredCarts:0,recovered:0}));
  const unit=period?unitForDays(days.length):'día';
  const rows=groupDays(days,unit,(total,row)=>({...total,carts:total.carts+row.carts,value:total.value+row.value,recoveredCarts:total.recoveredCarts+row.recoveredCarts,recovered:total.recovered+row.recovered}));
  return {unit,rows:rows.map(row=>({...row,label:unit==='mes'?monthLabel(row.date,false):dayLabel(row.date),detail:unit==='mes'?monthLabel(row.date,true):unit==='semana'?`Semana del ${dayLabel(row.date)}`:longDayLabel(row.date),key:row.date}))};
}
const pct=(value:number)=>`${Math.round(value*100)} %`;
function Hint({children}:{children:ReactNode}) { return <span className="p-op-hint" tabIndex={0}><Info aria-hidden="true"/><span role="tooltip">{children}</span></span>; }
const post=(path:string,body:object)=>fetch(`/api/insights/carts/${path}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(response=>response.ok,()=>false);

// Dónde se frenan: de los carritos que informan hasta dónde llegaron, cuántos quedaron en cada paso.
function Steps({steps}:{steps:CartsView['steps']}) {
  if(steps.total<3)return null;
  const rows=[['Dejaron sus datos y no eligieron envío',steps.datos],['Eligieron el envío y no el pago',steps.envio],['Llegaron a elegir cómo pagar',steps.pago]] as const,most=Math.max(steps.datos,steps.envio,steps.pago);
  const tip=most===steps.envio?'La mayoría se frena después de ver el envío: revisá cuánto cuesta y cuánto tarda.':most===steps.pago?'La mayoría se frena en el pago: revisá tus medios de pago y las cuotas.':'La mayoría se frena antes del envío: revisá que se vea claro cuánto cuesta y a dónde llega.';
  return <div className="p-card p-reveal"><h3 style={{marginBottom:10}}>Dónde se frenan</h3>
    {rows.map(([label,count])=><div className="p-op-deadRow" key={label}><span>{label}</span><b className="p-mono">{count}</b><div className="p-op-track"><i style={{width:`${count/steps.total*100}%`,background:'#f5c451'}}/></div></div>)}
    {most/steps.total>=.5&&<p className="p-op-why">{tip}</p>}
  </div>;
}

// Carritos abandonados: a quién escribirle, cuánto deja cada venta si se recupera, el mensaje listo y qué pasó después.
export default function AbandonedCarts({query,period,money,tiendanubeConnected,channels,products,onChange,onConnect}:{query:string;period:string;money:(value:number)=>string;tiendanubeConnected:boolean;channels:CartChannel[]|null;products:CartProduct[]|null;onChange?:()=>void;onConnect:()=>void}) {
  const seesProfit=useSeesProfit();
  const [data,setData]=useState<Summary|null>(null),[error,setError]=useState(false),[notice,setNotice]=useState(''),[now,setNow]=useState(0);
  const load=useCallback(async()=>{
    const response=await fetch(`/api/insights/carts?${query}`,{cache:'no-store'});
    if(!response.ok)throw new Error();
    return await response.json() as Summary;
  },[query]);
  useEffect(()=>{
    let cancelled=false;
    void Promise.resolve().then(()=>{if(!cancelled){setData(null);setError(false);setNow(Date.now());}});
    load().then(result=>{
      if(cancelled)return;
      const old=result.settings.saved||!result.canSeeContacts?null:oldMessages();
      setData(old?{...result,settings:{...result.settings,messages:old}}:result);
      if(old)void post('settings',{messages:old});
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[load]);
  const numbers=useMemo(()=>cartNumbers(channels||[],products||[]),[channels,products]);

  // La marca se ve al instante; si no se guarda, se vuelve atrás y se avisa.
  async function mark(cart:OpenCart,via:Via|null) {
    const previous=data,at=new Date().toISOString(),count=cart.contactCount||0;
    setNotice('');setNow(Date.now());
    setData(current=>current&&{...current,recent:current.recent.map(item=>item.externalId!==cart.externalId?item:via?{...item,contactedAt:at,contactedBy:'Vos',contactedVia:via,contactCount:count+1}:count>1?{...item,contactedAt:item.firstContactedAt||null,contactCount:count-1}:{...item,contactedAt:null,contactedBy:null,contactedVia:null,contactCount:0})});
    if(!await post('contacted',{ids:cart.ids,via})){setData(previous);setNotice('No pudimos guardar la marca. Intentá de nuevo.');return;}
    load().then(setData).catch(()=>undefined);
    onChange?.();
  }
  async function saveMessages(messages:CartMessages) {
    const ok=await post('settings',{messages});
    if(ok)setData(current=>current&&{...current,settings:{...current.settings,messages,saved:true}});
    return ok;
  }
  async function saveMail(mail:boolean) {
    setNotice('');
    setData(current=>current&&{...current,settings:{...current.settings,mail}});
    if(!await post('settings',{mail})){setData(current=>current&&{...current,settings:{...current.settings,mail:!mail}});setNotice('No pudimos guardar el cambio. Probá de nuevo.');}
  }

  const head=<div className="p-head"><div><div className="p-eyebrow">{period}</div><h1>Carritos abandonados</h1><p>Personas que dejaron sus datos en tu tienda y no terminaron de pagar.</p></div>
    {data&&tiendanubeConnected&&<label className="p-op-switch"><input type="checkbox" checked={data.settings.mail} disabled={!data.canSeeContacts} onChange={event=>void saveMail(event.target.checked)}/><i/><span>Avisarme por mail los carritos nuevos</span></label>}</div>;
  if(!tiendanubeConnected)return <>{head}<div className="p-card p-soon"><div><h2>Conectá tu tienda</h2><p className="p-sub">Los carritos abandonados vienen de tu tienda en Tiendanube o Shopify.</p><button type="button" className="p-btn p-primary" onClick={onConnect}>Ir a integraciones</button></div></div></>;
  if(error)return <>{head}<div className="p-notice p-warning" role="alert"><div><b>No pudimos cargar los carritos</b><p>Recargá la página para intentar de nuevo.</p></div></div></>;
  if(!data)return <>{head}<div className="p-empty">Buscando carritos…</div></>;
  if(!data.syncedAt)return <>{head}<div className="p-empty">Estamos trayendo tus carritos de los últimos 30 días. Aparecen después de la próxima actualización de tu tienda.</div></>;

  const pending=data.recent.filter(cart=>cart.canContact&&!cart.contactedAt&&!cart.waitingOrder),profits=data.recent.map(cart=>cartProfit(cart,numbers)),profit=profits.length===data.count&&profits.every(value=>value!==null)?profits.reduce<number>((sum,value)=>sum+value!,0):null;
  const old=pending.find(cart=>now-Date.parse(cart.createdAt)>7*86_400_000)||null,topMax=Math.max(1,...data.topProducts.map(product=>product.value));
  const delta=data.previousRate!==null&&data.count?data.rate-data.previousRate:null;
  return <>
    {head}
    <div className="p-grid p-g4" style={{marginBottom:16}}>
      <div className={`p-card p-kpi p-reveal ${data.pendingContact?'p-hero':''}`}><small>Para escribirles</small><b className="p-mono">{data.pendingContact===1?'1 persona':`${data.pendingContact.toLocaleString('es-AR')} personas`}</b><span className="p-sub">{`${money(data.pendingContactValue)} en sus carritos`}</span></div>
      <div className="p-card p-kpi p-reveal p-tone-r" style={{'--i':1} as CSSProperties}><small>Plata sin cobrar</small><b className="p-mono">{money(data.value)}</b><span className="p-sub">{seesProfit&&profit!==null&&data.count?`Si compraran todos, te quedarían ${money(profit)}`:data.count===1?'1 carrito':`${data.count.toLocaleString('es-AR')} carritos`}</span></div>
      <div className="p-card p-kpi p-reveal" style={{'--i':2} as CSSProperties}><small>Recuperado con tus mensajes</small><b className="p-mono">{money(data.recoveredAfterContactValue)}</b><span className="p-sub">{data.recoveredAlone?data.recoveredAlone===1?`Otra persona compró sin mensaje: ${money(data.recoveredAloneValue)}`:`Otras ${data.recoveredAlone} compraron sin mensaje: ${money(data.recoveredAloneValue)}`:data.recoveredAfterContact===1?'1 persona compró':`${data.recoveredAfterContact} personas compraron`}</span></div>
      <div className="p-card p-kpi p-reveal" style={{'--i':3} as CSSProperties}><small><span>Tasa de abandono</span> <Hint>De cada 100 personas que dejaron sus datos para comprar, cuántas no pagaron. Los que volvieron y compraron no cuentan.</Hint></small><b className="p-mono">{data.count?pct(data.rate):'—'}</b><span className="p-sub">{data.rateFrom?`Desde el ${longDate(argentinaDay(data.rateFrom))}, que es cuando empezamos a guardarlos`:delta!==null?<><span>{`Período anterior: ${pct(data.previousRate!)}`}</span> · {Math.abs(delta)<0.005?<span>igual</span>:delta<0?<span style={{color:'var(--green)'}}>mejoró</span>:<span style={{color:'var(--coral)'}}>empeoró</span>}</>:'De cada 100 que dejaron sus datos, cuántas no pagaron'}</span></div>
    </div>
    {notice&&<p className="p-sub p-warnLine" role="alert">{notice}</p>}
    <div className="p-op-cartGrid">
      <CartList data={data} now={now} messages={data.settings.messages} numbers={numbers} money={money} onMark={(cart,via)=>void mark(cart,via)}/>
      <div className="p-op-cartSide">
        {data.canSeeContacts&&<CartMessage messages={data.settings.messages} sample={pending[0]||null} oldSample={old} numbers={numbers} store={data.storeName} now={now} canEdit={data.canSeeContacts} money={money} onSave={saveMessages}/>}
        <Steps steps={data.steps}/>
        {data.topProducts.length>0&&<div className="p-card p-reveal"><h3 style={{marginBottom:10}}>Qué dejan en el carrito</h3>
          {data.topProducts.slice(0,5).map(product=><div className="p-op-deadRow" key={product.name}>
            <span>{product.name}</span><b className="p-mono">{money(product.value)}</b>
            <div className="p-op-track"><i style={{width:`${Math.max(1.5,product.value/topMax*100)}%`,background:'#ff6678'}}/></div>
            <small>{product.carts===1?'En 1 carrito':`En ${product.carts} carritos`}</small>
          </div>)}
        </div>}
      </div>
    </div>
    {(data.count>0||data.recovered>0)&&(()=>{const chart=cartChart(data.daily,data.period),words=CART_UNIT[chart.unit];return <div className="p-card p-reveal" style={{marginTop:16}}><div className="p-cardHead"><h3>{chart.unit==='día'?'Plata en carritos, día por día':chart.unit==='semana'?'Plata en carritos, semana por semana':'Plata en carritos, mes por mes'}</h3></div>
      <RpChart data={chart.rows} valueKey="value" secondKey={data.recovered?'recovered':null} secondColor="#32d583" secondName="Compraron después" secondTotal={money(data.recoveredValue)} type="bar" color="#ff6678" height={200} format={value=>money(value)} axisFormat={value=>compactMoney(value,money)} name="Sin cobrar" legend total={money(data.value)}
        average={chart.unit==='día'&&data.period?{label:'Promedio por día',format:value=>compactMoney(value,money)}:undefined}
        tipNote={point=>{const carts=Number(point.carts)||0,bought=Number(point.recoveredCarts)||0;if(!carts&&!bought)return `${words.That} no hubo carritos abandonados.`;return bought?`${carts.toLocaleString('es-AR')} sin cobrar y ${bought} que compraron después ${words.that}.`:`${carts.toLocaleString('es-AR')} sin cobrar ${words.that}.`;}}/>
    </div>;})()}
    <p className="p-ct-foot">El contacto del comprador se guarda cifrado, lo ven solo quienes pueden editar Ventas y clientes, y se borra a los 90 días.{seesProfit&&<> <span>Lo que te queda es antes de publicidad, con los costos promedio de tus últimos 30 días.</span></>}</p>
  </>;
}
