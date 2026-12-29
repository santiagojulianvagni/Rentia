'use client';

// Clientes: cuándo te compran (días y momento del día, con la conclusión escrita) y desde dónde
// (mapa de Argentina con las provincias pintadas, un círculo por ciudad y el ranking de provincias).
import { useMemo, useState, type ReactNode } from 'react';
import '../../app/panel/area-aj-clientes.css';
import { ARG_CABA_INSET, ARG_MAP_HEIGHT, ARG_MAP_VIEWBOX, ARG_MAP_WIDTH, ARG_PROVINCES, projectArg } from '../../lib/argentina-map';
import { boxesOverlap, cityRadius, labelBox, moneyBands, moneyTone, placeLabels, provinceShade, type Box, type CustomerGeo, type MoneyTone } from '../../lib/customer-geo';
import { DAY_SHORT, MIN_ORDERS_FOR_CONCLUSION, bestMoment, momentTotals, type BestMoment } from '../../lib/customer-moments';

const P='p-ajcl-';
const plural=(count:number,one:string,many:string)=>`${count.toLocaleString('es-AR')} ${count===1?one:many}`;

// marked: las que se destacan de verdad (ninguna, si la diferencia puede ser casualidad).
function Columns({items,labels,small,marked=[]}:{items:number[];labels:ReactNode[];small?:boolean;marked?:number[]}) {
  const max=Math.max(0,...items);
  return <>
    <div className={`${P}cols${small?` ${P}cols24`:''}`}>
      {items.map((count,index)=><div key={index} className={`${P}col${marked.includes(index)?` ${P}top`:''}${count===0?` ${P}zero`:''}`}>
        <em>{count.toLocaleString('es-AR')}</em>
        <i style={{height:`${count&&max?count/max*100:3}%`}}/>
      </div>)}
    </div>
    <div className={`${P}colLbls${small?` ${P}colLbls24`:''}`}>{labels.map((label,index)=><span key={index}>{label}</span>)}</div>
  </>;
}

// "los lunes, los jueves y los domingos". Cada parte va en su propio <span> para que se traduzca entera.
const Phrases=({rows}:{rows:BestMoment['days']})=><>{rows.map((row,index)=><span key={row.index}>{index>0&&(index===rows.length-1?<> <span>y</span> </>:', ')}<b>{row.phrase}</b></span>)}</>;
function Conclusion({total,days,moments}:BestMoment) {
  const orders=(rows:BestMoment['days'])=>rows.reduce((sum,row)=>sum+row.orders,0).toLocaleString('es-AR');
  return <><span>Te compran más</span> <Phrases rows={days.length?days:moments}/> <span>{`(${orders(days.length?days:moments)} de ${total.toLocaleString('es-AR')} ventas)`}</span>
    {days.length>0&&moments.length>0&&<> <span>y</span> <Phrases rows={moments}/> <span>{`(${orders(moments)} ventas)`}</span></>}. <span>{days.length&&moments.length?'Es un buen momento para publicar o lanzar una promo.':days.length?'La hora no cambia mucho.':'Los días son parecidos entre sí.'}</span></>;
}

// Qué días y a qué hora te compran (hora de Argentina), con la conclusión arriba.
export function WhenTheyBuy({days,hours,orders,period}:{days:number[];hours:number[];orders:number;period:string}) {
  const [view,setView]=useState<'momentos'|'horas'>('momentos');
  const best=bestMoment(days,hours);
  const moments=momentTotals(hours);
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead" style={{marginBottom:12}}>
      <div><h3>Qué días y a qué hora te compran</h3><span className="p-sub">{`${period} · ${plural(orders,'orden','órdenes')} · hora de Argentina`}</span></div>
    </div>
    <div className={`${P}best`}>
      <span className={`${P}bestIcon`} aria-hidden="true">★</span>
      <div>{best.days.length||best.moments.length?<><Conclusion {...best}/>{best.slow&&<> <span>{`${best.slow.phrase} ${best.slow.orders?'casi no te compran.':'no te compraron.'}`}</span></>}</>
        :best.total<MIN_ORDERS_FOR_CONCLUSION?<span>{`Con ${plural(best.total,'venta','ventas')} todavía no se puede decir cuál es tu mejor momento: una venta más cambia todo. Elegí un período más largo para verlo.`}</span>
        :<span>Te compran parejo: ningún día ni horario se destaca de verdad.</span>}</div>
    </div>
    <div className={`${P}when`}>
      <div className={`${P}chartBox`}>
        <h4>Qué días te compran</h4>
        <span className={`${P}dim`}>Órdenes por día de la semana</span>
        <Columns items={days} labels={DAY_SHORT} marked={best.days.map(row=>row.index)}/>
      </div>
      <div className={`${P}chartBox`}>
        <div className={`${P}row`}>
          <div><h4>A qué hora</h4><span className={`${P}dim`}>Órdenes según el momento del día</span></div>
          <span className={`${P}spacer`}/>
          <div className={`${P}seg`} role="group" aria-label="Cómo ver las horas">
            <button type="button" className={view==='momentos'?`${P}on`:''} aria-pressed={view==='momentos'} onClick={()=>setView('momentos')}>Momentos</button>
            <button type="button" className={view==='horas'?`${P}on`:''} aria-pressed={view==='horas'} onClick={()=>setView('horas')}>Hora por hora</button>
          </div>
        </div>
        {view==='momentos'
          ?<Columns items={moments.map(moment=>moment.orders)} marked={best.moments.map(row=>row.index)} labels={moments.map(moment=><>{moment.name}<small>{moment.range}</small></>)}/>
          :<Columns small items={hours} labels={hours.map((_,hour)=>hour%3===0?`${hour}`:'')}/>}
      </div>
    </div>
  </div>;
}

/* ---------- Mapa ---------- */

const TONE:Record<MoneyTone,string>={high:'#f5c451',mid:'#21d4c2',low:'#3b8cff'};
// Nombres largos, más cortos sobre el mapa.
const SHORT_NAME:Record<string,string>={'Ciudad de Buenos Aires':'CABA','San Miguel de Tucumán':'Tucumán','San Carlos de Bariloche':'Bariloche','San Salvador de Jujuy':'Jujuy','San Fernando del Valle de Catamarca':'Catamarca'};
const shortName=(name:string)=>SHORT_NAME[name]||name;
// Islas Malvinas (dibujo aproximado; el mapa de provincias no las trae).
const MALVINAS:Array<Array<[number,number]>>=[
  [[-61.3,-51.35],[-60.2,-51.25],[-59.95,-51.6],[-60.3,-52.1],[-61.2,-51.95]],
  [[-59.75,-51.4],[-58.5,-51.3],[-57.75,-51.55],[-58.3,-52.05],[-59.2,-52.3],[-59.8,-51.85]],
];
const MALVINAS_PATHS=MALVINAS.map(points=>`M${points.map(([lon,lat])=>{const {x,y}=projectArg(lat,lon);return `${x.toFixed(1)},${y.toFixed(1)}`;}).join('L')}Z`);
const MALVINAS_LABEL=projectArg(-52.75,-59.4);
const RANK_LIMIT=9,MIN_PROVINCE_ORDERS=3;
const LABEL_CHAR=7.6,LABEL_LINE=15;
// Cuadro aproximado del cartelito (en unidades del mapa, con el mapa a unos 340 px de ancho), para no dejar
// nombres cortados debajo de él.
function tipBox(point:{x:number;y:number;r:number},lines:string[],tipX:number):Box {
  const scale=340/ARG_MAP_WIDTH,width=(Math.max(...lines.map(line=>line.length))*6.6+26)/scale,height=50/scale;
  const shift=tipX<.25?.14:tipX>.75?.86:.5,bottom=point.y-point.r-12/scale;
  return {x1:point.x-width*shift,x2:point.x+width*(1-shift),y1:bottom-height,y2:bottom};
}

export function CustomerMap({geo,money}:{geo:CustomerGeo;money:(value:number)=>string}) {
  const [hover,setHover]=useState<string|null>(null);
  // undefined: la ciudad con más órdenes; null: ninguna.
  const [pinned,setPinned]=useState<string|null|undefined>(undefined);
  const [province,setProvince]=useState<string|null>(null);
  const [rankBy,setRankBy]=useState<'ventas'|'ganancia'>('ventas');
  const bands=useMemo(()=>moneyBands(geo.cities.map(city=>city.revenue)),[geo]);
  const points=useMemo(()=>{
    const maxOrders=geo.cities[0]?.orders||1;
    return geo.cities.map(city=>{const {x,y}=projectArg(city.lat,city.lon);return {...city,key:`${city.province}|${city.name}`,x,y,r:cityRadius(city.orders,maxOrders),tone:moneyTone(city.revenue,bands)};});
  },[geo,bands]);
  const labels=useMemo(()=>placeLabels(points.map(point=>({key:point.key,x:point.x,y:point.y,r:point.r,text:shortName(point.name)})),{width:ARG_MAP_WIDTH,height:ARG_MAP_HEIGHT,max:8,charWidth:LABEL_CHAR,lineHeight:LABEL_LINE}),[points]);
  const shades=useMemo(()=>{const maxOrders=geo.provinces[0]?.orders||1;return new Map(geo.provinces.map(row=>[row.id,provinceShade(row.orders,maxOrders)]));},[geo]);
  const activeKey=hover??(pinned===undefined?points[0]?.key??null:pinned);
  const active=points.find(point=>point.key===activeKey)??null;
  // Primero las grandes (vienen ordenadas por órdenes), así las chicas quedan arriba y se pueden tocar
  // aunque estén pegadas a una grande (por ejemplo las del Gran Buenos Aires al lado de CABA).
  const drawn=points;
  // Por lo que deja cada venta: solo las provincias con ventas suficientes para que el promedio diga algo.
  const byProfit=useMemo(()=>geo.provinces.filter(row=>row.orders>=MIN_PROVINCE_ORDERS&&row.profitPerOrder!==null).sort((left,right)=>right.profitPerOrder!-left.profitPerOrder!),[geo]);
  const profitView=rankBy==='ganancia'&&byProfit.length>1,list=profitView?byProfit:geo.provinces;
  const maxProvince=profitView?Math.max(1,byProfit[0].profitPerOrder!):geo.provinces[0]?.orders||1;
  const ranked=list.length<=RANK_LIMIT+1?list:list.slice(0,RANK_LIMIT);
  const rest=list.slice(ranked.length);
  const restOrders=rest.reduce((total,row)=>total+row.orders,0);
  const choose=(id:string|null)=>{
    setProvince(id);setHover(null);
    if(id){const top=points.find(point=>point.province===id);setPinned(top?top.key:null);}
  };
  const toggle=(id:string)=>choose(province===id?null:id);
  const tipX=active?active.x/ARG_MAP_WIDTH:0;
  const cityTitle=(point:typeof points[number])=>`${point.name}${point.province!=='caba'&&point.name!==point.provinceName?` (${point.provinceName})`:''}`;
  const cityLine=(point:typeof points[number])=>`${plural(point.orders,'orden','órdenes')} · ${money(point.revenue)}`;
  const tipTitle=active?cityTitle(active):'';
  const tipLine=active?cityLine(active):'';
  const covered=active?tipBox(active,[tipTitle,tipLine],tipX):null;

  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead" style={{marginBottom:4}}>
      <div><h3>Dónde están tus clientes</h3><span className="p-sub">Cada círculo es una ciudad: más grande, más órdenes. Tocá uno para ver el detalle.</span></div>
    </div>
    {!geo.withPlace?<div className="p-empty">Todavía no hay datos de provincia ni de ciudad.</div>:<div className={`${P}geo`}>
      <div>
        <div className={`${P}map`} onMouseLeave={()=>setHover(null)}>
          <svg viewBox={ARG_MAP_VIEWBOX} role="group" aria-label="Mapa de Argentina con las ciudades desde donde te compran">
            <defs>
              {(Object.keys(TONE) as MoneyTone[]).map(tone=><radialGradient key={tone} id={`${P}g-${tone}`}>
                <stop offset="0%" stopColor={TONE[tone]} stopOpacity=".5"/>
                <stop offset="100%" stopColor={TONE[tone]} stopOpacity="0"/>
              </radialGradient>)}
            </defs>
            {ARG_PROVINCES.map(row=>{
              const shade=shades.get(row.id)||0,on=province===row.id;
              return <path key={row.id} className={shade?`${P}prov`:undefined} d={row.d} fill={shade?`rgba(33,212,194,${(shade+(on?.12:0)).toFixed(3)})`:'rgba(255,255,255,.025)'}
                stroke={on?'#21d4c2':'rgba(155,176,193,.42)'} strokeWidth={on?1.8:.8} strokeLinejoin="round" onClick={shade?()=>toggle(row.id):undefined}><title>{row.id==='caba'?'CABA':row.name}</title></path>;
            })}
            {(()=>{const shade=shades.get('caba')||0,on=province==='caba';return <circle className={shade?`${P}prov`:undefined} cx={ARG_CABA_INSET.cx} cy={ARG_CABA_INSET.cy} r={ARG_CABA_INSET.r}
              fill={shade?`rgba(33,212,194,${(shade+(on?.12:0)).toFixed(3)})`:'rgba(255,255,255,.025)'} stroke={on?'#21d4c2':'rgba(155,176,193,.42)'} strokeWidth={on?1.8:.8} onClick={shade?()=>toggle('caba'):undefined}/>;})()}
            {MALVINAS_PATHS.map((d,index)=><path key={index} d={d} fill="rgba(255,255,255,.025)" stroke="rgba(155,176,193,.42)" strokeWidth=".8" strokeLinejoin="round" pointerEvents="none"/>)}
            <text x={MALVINAS_LABEL.x} y={MALVINAS_LABEL.y} textAnchor="middle" fill="#7890a5" fontSize="10.5" pointerEvents="none">Islas Malvinas</text>
            {drawn.map(point=><circle key={`g-${point.key}`} cx={point.x} cy={point.y} r={point.r*2.6} fill={`url(#${P}g-${point.tone})`}
              opacity={province&&point.province!==province?.15:1} pointerEvents="none"/>)}
            {drawn.map(point=>{
              const on=active?.key===point.key,dim=province!==null&&point.province!==province;
              return <circle key={point.key} className={`${P}dot`} cx={point.x} cy={point.y} r={point.r} fill={TONE[point.tone]} fillOpacity={dim?.2:.85}
                stroke={on?'#fff':'#07111f'} strokeWidth={on?2.2:1.3}
                tabIndex={0} role="button" aria-label={`${cityTitle(point)}: ${cityLine(point)}`}
                onMouseEnter={()=>setHover(point.key)} onClick={()=>{setPinned(point.key);setHover(null);}}
                onFocus={()=>setHover(point.key)} onBlur={()=>setHover(null)}
                onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setPinned(point.key);}}}/>;
            })}
            {points.filter(point=>labels.has(point.key)&&!(covered&&boxesOverlap(covered,labelBox({...point,text:shortName(point.name)},labels.get(point.key)!,LABEL_CHAR,LABEL_LINE)))).map(point=>{
              const left=labels.get(point.key)==='l',gap=point.r+4;
              return <text key={`t-${point.key}`} x={point.x+(left?-gap:gap)} y={point.y+4.5} textAnchor={left?'end':'start'}
                fill={province&&point.province!==province?'#3d5468':'#d9e3ec'} fontSize="13" fontWeight="700" pointerEvents="none"
                style={{paintOrder:'stroke',stroke:'#07111f',strokeWidth:3.5}}>{shortName(point.name)}</text>;
            })}
          </svg>
          {active?<div className={`${P}tip${tipX<.25?` ${P}tipL`:tipX>.75?` ${P}tipR`:''}`} style={{left:`${tipX*100}%`,top:`${(active.y-active.r)/ARG_MAP_HEIGHT*100}%`}}>
            <b>{tipTitle}</b>
            <span>{tipLine}</span>
          </div>:null}
        </div>
        {points.length?<div className={`${P}legend`}>
          <span><i style={{background:TONE.high}}/>{`Más de ${money(bands.high)}`}</span>
          <span><i style={{background:TONE.mid}}/>{`${money(bands.low)} a ${money(bands.high)}`}</span>
          <span><i style={{background:TONE.low}}/>{`Menos de ${money(bands.low)}`}</span>
        </div>:null}
        {geo.unlocated?<div className={`${P}dim`} style={{marginTop:6}}>{`${plural(geo.unlocated,'orden','órdenes')} sin ciudad reconocida`}</div>:null}
      </div>

      <div>
        <div className={`${P}row`} style={{marginBottom:6}}>
          <b style={{fontSize:13.5}}>Provincias</b>
          <span className={`${P}spacer`}/>
          {province&&<button type="button" className={`${P}link`} onClick={()=>choose(null)}>Ver todas</button>}
          {byProfit.length>1&&<div className={`${P}seg`} role="group" aria-label="Cómo ordenar las provincias">
            <button type="button" className={profitView?'':`${P}on`} aria-pressed={!profitView} onClick={()=>setRankBy('ventas')}>Las que más compran</button>
            <button type="button" className={profitView?`${P}on`:''} aria-pressed={profitView} onClick={()=>setRankBy('ganancia')}>Las que más dejan</button>
          </div>}
        </div>
        <div className={`${P}dim`} style={{marginBottom:8}}>{profitView?`Lo que te deja cada venta, en promedio, antes de publicidad. Solo provincias con ${MIN_PROVINCE_ORDERS} ventas o más.`:'Tocá una para marcarla en el mapa.'}</div>
        {geo.provinces.length?<div className={`${P}rank`}>
          {ranked.map((row,index)=><button key={row.id} type="button" className={`${P}rankRow${province===row.id?` ${P}on`:''}`} aria-pressed={province===row.id} onClick={()=>toggle(row.id)}>
            <em>{index+1}</em>
            <b>{row.name}</b>
            <span>{profitView?<>{row.profitPerOrder!<0?`perdés ${money(-row.profitPerOrder!)} por venta`:`${money(row.profitPerOrder!)} por venta`} · <span>{plural(row.orders,'orden','órdenes')}</span></>:`${plural(row.orders,'orden','órdenes')} · ${money(row.revenue)} · ${Math.round(row.share*100)} %`}</span>
            <div className={`${P}bar`}><i style={{width:`${Math.max(0,profitView?row.profitPerOrder!:row.orders)/maxProvince*100}%`}}/></div>
          </button>)}
        </div>:<div className="p-empty">Todavía no hay datos de provincia.</div>}
        {rest.length?<div className={`${P}dim`} style={{marginTop:8,paddingLeft:9}}>{!profitView&&rest.every(row=>row.orders===1)
          ?`Y ${rest.length} provincias más con 1 orden cada una.`
          :`Y ${rest.length} provincias más, con ${plural(restOrders,'orden','órdenes')} en total.`}</div>:null}
      </div>
    </div>}
  </div>;
}
