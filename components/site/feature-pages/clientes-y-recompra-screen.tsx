'use client';

// Pantalla que se puede tocar de la página "Clientes y recompra". Datos ilustrativos.
// Copia lo que muestra el panel en Clientes y en Lifetime Value: valor de vida, recompra a 30/60/90/180
// días, cuántas veces compran, cohortes por mes de primera compra, cuánto cuesta conseguir un cliente
// contra lo que deja, y desde dónde y cómo pagan.
import './clientes-y-recompra.css';
import { useState } from 'react';
import { Clock } from 'lucide-react';

const money=(value:number)=>`$\u00a0${Math.round(value).toLocaleString('es-AR')}`;
const ratioText=(value:number)=>`${value.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})} a 1`;

// Historial importado: 3.120 clientes, 4.306 compras, $ 191.568.000 facturados.
const REPURCHASE:[number,number,number][]=[[30,9,2940],[60,15,2610],[90,19,2280],[180,23,1430]];
const FREQUENCY:[string,number,number][]=[['1 compra',2371,113025000],['2 compras',512,43010000],['3 compras',148,18240000],['4 o más',89,17293000]];
const CUSTOMERS=FREQUENCY.reduce((sum,[,count])=>sum+count,0);
const REVENUE=FREQUENCY.reduce((sum,[,,value])=>sum+value,0);

// Cohortes por mes de primera compra. rate: % que volvió a comprar en cada mes; value: lo comprado
// en promedio por cliente hasta ese mes. El último mes de cada fila es diciembre, todavía en curso.
const COHORTS:{month:string;customers:number;rate:number[];value:number[]}[]=[
  {month:'Jul 2026',customers:238,rate:[4,9,6,5,4,3],value:[46200,50900,54100,57000,59300,61200]},
  {month:'Ago 2026',customers:251,rate:[3,10,7,5,4],value:[45800,50700,54300,56900,59000]},
  {month:'Sep 2026',customers:266,rate:[4,8,6,5],value:[44900,49100,52400,55100]},
  {month:'Oct 2026',customers:312,rate:[5,11,7],value:[47300,53000,56900]},
  {month:'Nov 2026',customers:402,rate:[3,6],value:[41200,44100]},
  {month:'Dic 2026',customers:214,rate:[2],value:[43600]},
];

// Cuánto cuesta conseguir un cliente: inversión del mes ÷ clientes nuevos del mes, contra la
// ganancia de vida (valor de vida × margen antes de publicidad).
const LIFETIME_VALUE=61400, MARGIN=0.38;
const MONTHS:{label:string;spend:number;newCustomers:number}[]=[
  {label:'Septiembre',spend:1900000,newCustomers:266},
  {label:'Octubre',spend:2600000,newCustomers:312},
  {label:'Noviembre',spend:5400000,newCustomers:402},
];

// Noviembre: 520 órdenes pagas.
const WHO:Record<'Provincias'|'Medios de pago'|'Cuotas',[string,number][]>={
  Provincias:[['Buenos Aires',239],['CABA',109],['Córdoba',47],['Santa Fe',36],['Mendoza',21],['Otros',68]],
  'Medios de pago':[['Tarjeta de crédito',250],['Transferencia',114],['Dinero en cuenta',73],['Tarjeta de débito',57],['Efectivo (Rapipago, Pago Fácil)',26]],
  Cuotas:[['3 cuotas',213],['1 pago',198],['6 cuotas',109]],
};
const WHO_ORDERS=520;

type Tab='Recompra'|'Cohortes'|'Cuánto invertir'|'Quién compra';

function Bars({rows}:{rows:{label:string;value:string;width:number;foot:string}[]}) {
  return <ul className="crBars">{rows.map(row=><li key={row.label}>
    <div><span>{row.label}</span><b>{row.value}</b></div>
    <i><i style={{width:`${row.width}%`}}/></i>
    <small>{row.foot}</small>
  </li>)}</ul>;
}

export default function CustomersDemo() {
  const [tab,setTab]=useState<Tab>('Recompra');
  const [freqBy,setFreqBy]=useState<'clientes'|'facturacion'>('clientes');
  const [cohortView,setCohortView]=useState<'rate'|'value'>('rate');
  const [month,setMonth]=useState('Noviembre');
  const [who,setWho]=useState<keyof typeof WHO>('Provincias');

  const lifetimeProfit=LIFETIME_VALUE*MARGIN;
  const selected=MONTHS.find(item=>item.label===month)!;
  const costPerCustomer=selected.spend/selected.newCustomers;
  const ratio=lifetimeProfit/costPerCustomer;
  const verdict:[string,string,string]=ratio>=3?['Muy sano','g','Cada cliente te deja bastante más de lo que cuesta conseguirlo. Hay margen para invertir más.']
    :ratio>=1?['Poco margen','a','Recuperás lo que cuesta conseguir cada cliente, pero con poco margen. Ojo antes de subir la inversión.']
    :['Pierde plata','r','Conseguir un cliente te cuesta más de lo que te deja en toda su vida. Revisá campañas o trabajá la recompra.'];
  const september=MONTHS[0].spend/MONTHS[0].newCustomers;
  const maxCohort=Math.max(...COHORTS.flatMap(cohort=>cohortView==='rate'?cohort.rate:cohort.value));

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Clientes y recompra</b><span>Historial desde dic 2025</span>
      <div className="pnSeg crTabs" role="tablist" aria-label="Vistas">{(['Recompra','Cohortes','Cuánto invertir','Quién compra'] as const).map(item=><button type="button" role="tab" aria-selected={tab===item} key={item} className={tab===item?'on':''} onClick={()=>setTab(item)}>{item}</button>)}</div>
    </div>

    {tab==='Recompra'&&<>
      <div className="crKpis">
        <div><small>Valor de vida promedio</small><b>{money(LIFETIME_VALUE)}</b><span>Lo que compra un cliente en total · mediana {money(38900)}</span></div>
        <div><small>Clientes que vuelven</small><b>24 %</b><span>Dejan el 41 % de tu facturación</span></div>
        <div><small>Compras por cliente</small><b>1,38</b><span>En promedio, en todo el historial</span></div>
        <div><small>Tiempo entre compras</small><b>47 días</b><span>Lo habitual de quienes vuelven</span></div>
      </div>
      <p className="pnHurt"><b>Pocos vuelven, pero pesan mucho:</b> 1 de cada 4 clientes vuelve a comprar y esos dejan el 41 % de tu facturación. La mayoría de los que vuelven lo hace dentro de los 60 días: la promo de recompra conviene mandarla antes.</p>
      <div className="crCols">
        <div className="crBox">
          <div className="crBoxHead"><div><b>¿Cuántos vuelven a comprar?</b><small>De los que compraron por primera vez, cuántos volvieron en cada plazo.</small></div></div>
          <Bars rows={REPURCHASE.map(([days,rate,eligible])=>({label:`Dentro de ${days} días`,value:`${rate} %`,width:rate/25*100,foot:`Sobre ${eligible.toLocaleString('es-AR')} clientes con al menos ${days} días desde su primera compra`}))}/>
        </div>
        <div className="crBox">
          <div className="crBoxHead"><div><b>¿Cuántas veces compran?</b><small>{freqBy==='clientes'?'Parte de tus clientes.':'Parte de tu facturación.'}</small></div>
            <div className="crMini"><button type="button" aria-pressed={freqBy==='clientes'} className={freqBy==='clientes'?'on':''} onClick={()=>setFreqBy('clientes')}>Clientes</button><button type="button" aria-pressed={freqBy==='facturacion'} className={freqBy==='facturacion'?'on':''} onClick={()=>setFreqBy('facturacion')}>Facturación</button></div></div>
          <Bars rows={FREQUENCY.map(([label,count,revenue])=>{const share=freqBy==='clientes'?count/CUSTOMERS:revenue/REVENUE;return {label,value:`${Math.round(share*100)} %`,width:share*100,foot:`${count.toLocaleString('es-AR')} clientes · ${money(revenue)}`};})}/>
        </div>
      </div>
    </>}

    {tab==='Cohortes'&&<>
      <p className="pnHurt"><b>El mes que más vuelven es el siguiente:</b> entre el 8 % y el 11 % de cada grupo compra de nuevo el mes después de su primera compra (sin contar diciembre, que está en curso). Después baja de a poco.</p>
      <div className="crBoxHead">
        <div><b>Clientes por mes de primera compra</b><small>{cohortView==='rate'?'Qué parte de cada grupo volvió a comprar en cada mes (mes 0 = el mismo mes).':'Cuánto lleva comprado, en promedio, cada cliente del grupo hasta ese mes.'}</small></div>
        <div className="crMini"><button type="button" aria-pressed={cohortView==='rate'} className={cohortView==='rate'?'on':''} onClick={()=>setCohortView('rate')}>% que volvió</button><button type="button" aria-pressed={cohortView==='value'} className={cohortView==='value'?'on':''} onClick={()=>setCohortView('value')}>Valor acumulado</button></div>
      </div>
      <div className="crCohort" role="table" aria-label="Cohortes de ejemplo">
        <div className="crHead" role="row"><span role="columnheader">Primera compra</span><span role="columnheader" className="crN">Clientes</span>{[0,1,2,3,4,5].map(offset=><span role="columnheader" key={offset} className={`m${offset}`}>Mes {offset}</span>)}</div>
        {COHORTS.map(cohort=>{const values=cohortView==='rate'?cohort.rate:cohort.value;return <div key={cohort.month} role="row">
          <span role="rowheader">{cohort.month}</span><span role="cell" className="crN">{cohort.customers}</span>
          {[0,1,2,3,4,5].map(offset=>{const value=values[offset];if(value===undefined)return <span role="cell" key={offset} className={`m${offset}`}/>;
            return <span role="cell" key={offset} className={`m${offset}${offset===values.length-1?' crLive':''}`} style={{background:`rgba(33,212,194,${.1+value/maxCohort*.5})`}}>{cohortView==='rate'?`${value} %`:money(value)}</span>;})}
        </div>;})}
      </div>
      <small className="pnNote">Borde punteado: diciembre, todavía en curso. En el celular se ven los primeros meses de cada grupo.</small>
    </>}

    {tab==='Cuánto invertir'&&<>
      <div className="crBoxHead" style={{marginTop:14}}>
        <div><b>¿Cuánto podés gastar para conseguir un cliente?</b><small>Lo que te deja un cliente en toda su vida, contra lo que costó en publicidad cada cliente nuevo del mes.</small></div>
        <div className="crMini">{MONTHS.map(item=><button type="button" key={item.label} aria-pressed={month===item.label} className={month===item.label?'on':''} onClick={()=>setMonth(item.label)}>{item.label}</button>)}</div>
      </div>
      <div className="crCheck">
        <div><small>Ganancia de vida por cliente</small><b>{money(lifetimeProfit)}</b><span>Valor de vida {money(LIFETIME_VALUE)} × tu margen antes de publicidad (38 %)</span></div>
        <div><small>Costo por cliente nuevo</small><b>{money(costPerCustomer)}</b><span>{money(selected.spend)} en publicidad ÷ {selected.newCustomers} clientes nuevos</span></div>
        <div><small>Relación</small><b>{ratioText(ratio)}</b><span>Lo sano es 3 a 1 o más</span></div>
      </div>
      <p className="crVerdict"><i className={`pnState ${verdict[1]}`}>{verdict[0]}</i>{verdict[2]}</p>
      {month!=='Septiembre'&&<p className="pnHurt"><b>Conseguir clientes salió más caro:</b> en {month.toLowerCase()} cada cliente nuevo costó {money(costPerCustomer)}, {costPerCustomer/september>=1.5?`casi ${Math.round(costPerCustomer/september)} veces`:`un ${Math.round((costPerCustomer/september-1)*100)} % más`} que en septiembre ({money(september)}).</p>}
    </>}

    {tab==='Quién compra'&&<>
      <div className="crBoxHead" style={{marginTop:14}}>
        <div><b>Noviembre · {WHO_ORDERS} órdenes pagas</b><small>Desde dónde te compran y cómo pagan.</small></div>
        <div className="crMini">{(Object.keys(WHO) as (keyof typeof WHO)[]).map(item=><button type="button" key={item} aria-pressed={who===item} className={who===item?'on':''} onClick={()=>setWho(item)}>{item}</button>)}</div>
      </div>
      <Bars rows={WHO[who].map(([label,orders])=>({label,value:`${Math.round(orders/WHO_ORDERS*100)} %`,width:orders/WHO[who][0][1]*100,foot:`${orders} órdenes`}))}/>
      <p className="crBest"><Clock aria-hidden="true"/><span>El momento con más ventas: <b>domingos a las 21 h</b>. Buen horario para publicar o lanzar una promo.</span></p>
    </>}

    <small className="pnNote">Vista ilustrativa con datos de ejemplo. Para medir la recompra, Rentia usa solo un código seudónimo del cliente: nunca su nombre ni su mail.</small>
  </div>;
}
