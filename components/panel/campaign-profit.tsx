'use client';

import { campaignTotals, LIMIT_ABOVE, LIMIT_BELOW, type CampaignProfitRow } from '../../lib/campaign-profit';
import { BreakEvenCard, ProfitPerOrderCard, type BreakEvenMetrics } from './ad-breakeven';
import { splitCampaignNames } from '../../lib/plain-labels';
import '../../app/panel/area-cuenta.css';
import { TermHelp } from '../../app/panel/shared';
import CardTable from './card-table';
import type { AdControl } from '../../lib/ad-control';
import { CampaignChanges, CampaignControlNotice, CampaignSwitch } from './campaign-switch';

const verdictChip:Record<CampaignProfitRow['verdict'],[string,string]>={gana:['Rentable','p-g'],limite:['Al límite','p-a'],pierde:['Pierde plata','p-r'],'sin-margen':['Falta margen','p-n']};
const ratio=(value:number|null)=>value===null?'—':`${value.toFixed(2).replace('.',',')}x`;
const percent=(value:number|null)=>value===null?'—':`${(value*100).toFixed(1).replace('.',',')} %`;

type Brand={breakEven:number|null;roas:number|null;margin:number|null};
type ProductBreakEven={name:string;margin:number;breakEven:number|null;units:number};

// ROAS de equilibrio de la marca: la barra va de 0 a un poco más que el mayor de los dos valores,
// pintada en rojo (pierde), amarillo (al límite) y verde (rentable).
function BrandBreakEven({brand}:{brand:Brand}) {
  const breakEven=brand.breakEven;
  if(breakEven===null)return <div className="p-card p-reveal"><span className="p-eyebrowS">ROAS DE EQUILIBRIO DE TU MARCA</span><div className="p-beBig p-mono">—</div><p className="p-sub">Para calcularlo necesitamos órdenes con todos sus costos cargados.</p></div>;
  const max=Math.max(breakEven*2,(brand.roas||0)*1.15),pos=(value:number)=>Math.min(100,value/max*100),at=(value:number)=>`${pos(value)}%`;
  // La etiqueta se centra en la marca, salvo cerca de los bordes, donde se apoya hacia adentro para no salirse.
  const label=(value:number)=>({left:at(value),transform:`translateX(${pos(value)<15?'0':pos(value)>85?'-100%':'-50%'})`});
  const red=breakEven*LIMIT_BELOW/max*100,amber=breakEven*LIMIT_ABOVE/max*100;
  const roas=brand.roas,state=roas===null?null:roas>=breakEven*LIMIT_ABOVE?'Rentable':roas>=breakEven*LIMIT_BELOW?'Al límite':'Pierde plata';
  return <div className="p-card p-reveal">
    <span className="p-eyebrowS">ROAS DE EQUILIBRIO DE TU MARCA</span>
    <div className="p-beBig p-mono">{ratio(breakEven)}</div>
    <p className="p-sub" style={{margin:'2px 0 0'}}>Cada $ 1 en publicidad tiene que traer {`$ ${breakEven.toFixed(2).replace('.',',')}`} en ventas para no perder plata. Sale de tu margen real antes de publicidad ({percent(brand.margin)}) y se recalcula solo cuando cambian tus costos. Es el mismo equilibrio que usan las campañas de la tabla, salvo las de Mercado Libre, que usan el margen de tus ventas en Mercado Libre.</p>
    <div className="p-beGauge" style={{background:`linear-gradient(90deg,#ff6678 0 ${red}%,#f5c451 ${red}% ${amber}%,#32d583 ${amber}% 100%)`}} role="img" aria-label={`ROAS de equilibrio ${ratio(breakEven)}${roas!==null?`, tu ROAS ${ratio(roas)}`:''}`}>
      <i style={{left:at(breakEven)}}/><span style={label(breakEven)}>Equilibrio {ratio(breakEven)}</span>
      {roas!==null&&<><i style={{left:at(roas)}}/><span className="p-beYou" style={label(roas)}>Vos {ratio(roas)}</span></>}
    </div>
    <div className="p-beLegend"><span>Pierde plata</span><span>Al límite</span><span>Rentable</span></div>
    {state&&<p className="p-sub" style={{margin:'10px 0 0'}}>Tu ROAS general (toda la facturación de la tienda sobre toda la inversión) está <b style={{color:'var(--text)'}}>{state==='Rentable'?'en zona rentable':state==='Al límite'?'al límite':'abajo del equilibrio'}</b>.</p>}
  </div>;
}

function ProductBreakEvens({products}:{products:ProductBreakEven[]}) {
  return <div className="p-card p-reveal" style={{'--i':1} as React.CSSProperties}>
    <span className="p-eyebrowS">ROAS MÍNIMO POR PRODUCTO</span>
    {products.length?<ul className="p-beList">{products.map(product=><li key={product.name}><span title={product.name}><span className="p-beName">{product.name}</span><small className="p-sub"> · margen {percent(product.margin)}</small></span><b className={`p-mono ${product.breakEven===null||product.breakEven>8?'p-neg':''}`}>{product.breakEven===null?'No deja margen':ratio(product.breakEven)}</b></li>)}</ul>
    :<p className="p-sub">Aparece cuando tus productos más vendidos tienen el costo cargado.</p>}
    <p className="p-sub" style={{fontSize:12,margin:'8px 0 0'}}>Cuanto más bajo, más fácil es que una campaña de ese producto deje plata.</p>
  </div>;
}

const channelLogo:Record<CampaignProfitRow['channel'],string>={meta:'/brands/meta.png',mercadolibre:'/brands/mercado-libre-icon.png',tiktok:'/brands/tiktok.png',google_ads:'/brands/google-ads.png'};
const channelLabel:Record<CampaignProfitRow['channel'],string>={meta:'Meta Ads',mercadolibre:'Mercado Libre Ads',tiktok:'TikTok Ads',google_ads:'Google Ads'};

// Ganancia estimada por campaña de Meta Ads, Mercado Libre Product Ads, TikTok Ads y Google Ads.
// TikTok y Google usan el mismo margen que Meta (los tres llevan a la tienda online).
export default function CampaignProfit({rows,money,metaMargin,meliMargin,metaComparable,meliComparable,metaConnected,meliConnected,tiktokConnected=false,tiktokComparable=true,googleConnected=false,googleComparable=true,period,onNavigate,brand,products=[],metrics,complete=true,control,onCampaignChanged}:{control?:AdControl;onCampaignChanged?:(control:AdControl)=>Promise<unknown>|void;metrics?:BreakEvenMetrics|null;complete?:boolean;rows:CampaignProfitRow[];money:(value:number)=>string;metaMargin:number|null;meliMargin:number|null;metaComparable:boolean;meliComparable:boolean;metaConnected:boolean;meliConnected:boolean;tiktokConnected?:boolean;tiktokComparable?:boolean;googleConnected?:boolean;googleComparable?:boolean;period:string;onNavigate:(section:string)=>void;brand?:Brand;products?:ProductBreakEven[]}) {
  const totals=campaignTotals(rows);
  // Lo que comparten todos los nombres va una sola vez arriba; cada fila muestra lo que la distingue.
  const names=splitCampaignNames(rows.map(row=>row.name));
  const nameOf=new Map(rows.map((row,index)=>[row.key,names.rows[index]]));
  // La publicidad cargada a mano también cuenta: con ella ya se puede calcular el ROAS mínimo y la ganancia por pedido.
  const storeAds=metaConnected||tiktokConnected||googleConnected,anyAds=storeAds||meliConnected||(metrics?.totalAdSpend||0)>0;
  const storeNames=[metaConnected&&'Meta',tiktokConnected&&'TikTok',googleConnected&&'Google'].filter(Boolean) as string[];
  const storeLabel=storeNames.length>1?`${storeNames.slice(0,-1).join(', ')} y ${storeNames.at(-1)}`:storeNames[0]||'';
  // Solo se avisa que falta el margen de un canal si ese canal tiene campañas con inversión.
  const marginMissing=(rows.some(row=>row.channel==='meta'||row.channel==='tiktok'||row.channel==='google_ads')&&metaMargin===null)||(rows.some(row=>row.channel==='mercadolibre')&&meliMargin===null);
  // Pausar o activar: solo con el permiso de Meta y si la persona puede hacer cambios.
  const switchable=Boolean(control?.state==='ready'&&onCampaignChanged);
  return <>
    <div className="p-head"><div><div className="p-eyebrow">PUBLICIDAD · {period}</div><h1>Ganancia por campaña</h1><p>Cuánta plata deja o se lleva cada campaña después de pagar productos, envíos, comisiones, impuestos y la propia publicidad.</p></div></div>
    {metrics&&anyAds?<><div className="p-pg-grid"><BreakEvenCard metrics={metrics} complete={complete}/><ProfitPerOrderCard metrics={metrics} money={money} period={period}/></div><p className="p-pg-sub" style={{margin:'-6px 0 16px'}}>El ROAS mínimo de cada producto está en <button type="button" className="p-linkBtn" onClick={()=>onNavigate('productos')}>Productos</button>.</p></>
    :brand&&anyAds&&<div className="p-beGrid"><BrandBreakEven brand={brand}/><ProductBreakEvens products={products}/></div>}
    <div className="p-grid p-g4" style={{marginBottom:16}}>
      <div className={`p-card p-kpi p-reveal ${totals.profit<0?'p-tone-r':'p-hero'}`}><small>Ganancia estimada total <TermHelp term="Ganancia por campaña"/></small><b className="p-mono">{rows.length?money(totals.profit):'—'}</b><span className="p-sub">Sumando todas las campañas con margen</span></div>
      <div className="p-card p-kpi p-reveal" style={{'--i':1} as React.CSSProperties}><small>Rentables</small><b className="p-mono">{totals.winners}</b><span className="p-sub">{totals.atLimit?`${totals.atLimit} más al límite`:`de ${rows.length} con inversión`}</span></div>
      <div className={`p-card p-kpi p-reveal ${totals.losers?'p-tone-r':''}`} style={{'--i':2} as React.CSSProperties}><small>Pierden plata</small><b className="p-mono">{totals.losers}</b><span className="p-sub">{totals.losers?`${money(Math.abs(totals.lost))} estimados`:'Ninguna en el período'}</span></div>
      <div className="p-card p-kpi p-reveal" style={{'--i':3} as React.CSSProperties}><small>Margen aplicado <TermHelp term="Margen antes de publicidad"/></small><b className="p-mono" style={{fontSize:20}}>{storeAds?`${storeLabel} ${percent(metaMargin)}`:''}{storeAds&&meliConnected?' · ':''}{meliConnected?`ML ${percent(meliMargin)}`:''}{!storeAds&&!meliConnected?(anyAds?percent(metaMargin):'—'):''}</b><span className="p-sub">Margen antes de publicidad</span></div>
    </div>
    {marginMissing&&<div className="p-notice p-warning" role="status"><div><b>Falta el margen de un canal</b><p>Para estimar la ganancia necesitamos al menos algunas órdenes con todos sus costos cargados en ese canal.</p></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate('costos')}>Completar costos</button></div>}
    {(!metaComparable&&metaConnected)||(!meliComparable&&meliConnected)||(!tiktokComparable&&tiktokConnected)||(!googleComparable&&googleConnected)?<div className="p-note">Una cuenta publicitaria está en otra moneda que tu tienda: sus campañas se muestran pero sin comparar contra el margen.</div>:null}
    {onCampaignChanged&&<CampaignControlNotice control={control}/>}
    {!anyAds?<div className="p-card p-soon"><div><h2>Conectá tu publicidad</h2><p className="p-sub">Con Meta Ads o Mercado Libre Product Ads vas a ver qué campañas dejan ganancia y cuáles la pierden.</p><button type="button" className="p-btn p-primary" onClick={()=>onNavigate('integraciones')}>Ir a integraciones</button></div></div>
    :!rows.length?<div className="p-empty">No hay campañas con inversión en este período.</div>
    :<CardTable className="p-fit p-reveal">{names.prefix&&<div className="p-cd-groupHead">Campañas de {names.prefix}<span className="p-soloMouse"> · pasá el mouse para ver el nombre completo</span></div>}<table>
      <thead><tr><th>Campaña</th><th className="p-r">Presupuesto</th><th className="p-r">Inversión</th><th className="p-r" data-label="Ventas atribuidas">Ventas atribuidas <TermHelp term="Ventas atribuidas"/></th><th className="p-r" data-label="ROAS">ROAS <TermHelp term="ROAS"/></th><th className="p-r" data-label="Equilibrio">Equilibrio <TermHelp term="Equilibrio"/></th><th className="p-r">Ganancia estimada</th><th>Estado</th>{switchable&&<th data-label="">En Meta</th>}</tr></thead>
      <tbody>{rows.map(row=>{const [label,tone]=verdictChip[row.verdict];return <tr key={row.key} data-focus={row.name}>
        <td><span className="p-chan"><img src={channelLogo[row.channel]} alt=""/><span className="p-campaignName p-cd-campaign" title={row.name}><b>{nameOf.get(row.key)?.name||row.name}</b><small className="p-sub">{[nameOf.get(row.key)?.tail,channelLabel[row.channel]].filter(Boolean).join(' · ')}{row.active?'':' · pausada'}</small>{row.profit!==null&&<span className="p-keySm">Ganancia <b className={`p-mono ${row.profit<0?'p-neg':'p-pos'}`}>{money(row.profit)}</b></span>}</span></span></td>
        <td className="p-r p-mono">{row.dailyBudget?<>{money(row.dailyBudget)}<small className="p-sub">/día</small></>:'—'}</td>
        <td className="p-r p-mono">{money(row.spend)}</td>
        <td className="p-r p-mono">{money(row.revenue)}</td>
        <td className="p-r p-mono"><b>{ratio(row.spend?row.roas:null)}</b></td>
        <td className="p-r p-mono">{ratio(row.breakEvenRoas)}</td>
        <td className={`p-r p-mono ${row.profit===null?'':row.profit<0?'p-neg':'p-pos'}`}>{row.profit===null?'—':money(row.profit)}</td>
        <td><span className={`p-chip ${tone}`}>{label}</span></td>
        {switchable&&<td className="p-pg-switchCell">{row.channel==='meta'&&<CampaignSwitch campaignId={row.key.slice(5)} name={row.name} status={row.switchStatus} profit={row.profit} dailyBudget={row.dailyBudget} period={period} money={money} onChanged={onCampaignChanged!}/>}</td>}
      </tr>;})}</tbody>
    </table></CardTable>}
    <CampaignChanges control={control}/>
    <div className="p-note p-reveal" style={{marginTop:16}}><b>Cómo se calcula:</b> ventas que la plataforma atribuye a la campaña × tu margen antes de publicidad − inversión. El margen es el de toda la tienda; en Mercado Libre Product Ads, el de tus ventas en Mercado Libre. El <b>equilibrio</b> es el ROAS mínimo para no perder plata: el mismo número de «Para no perder plata». <b>Rentable</b>: ROAS al menos 15 % arriba del equilibrio. <b>Al límite</b>: entre un 5 % abajo y un 15 % arriba. Es una estimación: las órdenes todavía no traen la campaña que las generó.</div>
  </>;
}
