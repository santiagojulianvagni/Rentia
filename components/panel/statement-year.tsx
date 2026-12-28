'use client';

import { useEffect, useRef } from 'react';
import { onlyFixedCosts, sumStatements } from '../../lib/statement-view';
import { lineShare, type StatementLine } from '../../lib/income-statement';
import { monthName, percent, shortMonth, type PrintLanguage } from '../../lib/statement-print';

export type YearMonth={month:string;partial:boolean;lines:StatementLine[];orders:number;missingAds:boolean};
const amountOf=(lines:StatementLine[],key:string)=>lines.find(line=>line.key===key)?.amount||0;
const inText=(month:string)=>monthName(month).toLowerCase();

// Varios meses uno al lado del otro, con el total: resumen, ganancia de cada mes y la tabla completa.
export default function StatementYear({months,language,money,taxPending,firstMonth,onOpen}:{months:YearMonth[];language:PrintLanguage;money:(value:number)=>string;taxPending:boolean;firstMonth:string|null;onOpen:(month:string)=>void}) {
  // Si no entran todos los meses, la tabla arranca mostrando los últimos.
  const wrap=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(wrap.current)wrap.current.scrollLeft=wrap.current.scrollWidth;},[]);
  const total=sumStatements(months.map(item=>item.lines)),sold=amountOf(total,'revenue'),net=amountOf(total,'net');
  // Impuestos sin confirmar: no es que sean $ 0, es que faltan.
  const empty=(key:string)=>taxPending&&key==='taxes';
  const share=lineShare({amount:net,kind:'total'},sold);
  const results=months.map(item=>({...item,net:amountOf(item.lines,'net'),sold:amountOf(item.lines,'revenue')}));
  // El mejor y el peor salen de los meses terminados: uno por la mitad no se compara con uno entero.
  const idle=results.filter(item=>onlyFixedCosts(item.lines)),closed=results.filter(item=>!item.partial&&item.sold>0).sort((a,b)=>b.net-a.net),best=closed.length>1&&closed[0].net>0?closed[0]:null,worst=closed.length>1&&closed.at(-1)!.net<0?closed.at(-1)!:null;
  const top=Math.max(0,...results.map(item=>item.net)),low=Math.max(0,...results.map(item=>-item.net)),range=top+low||1;
  const gaps=results.filter(item=>item.missingAds).length,partial=results.some(item=>item.partial);
  return <>
    <div className={`p-card p-stStory ${net<0?'p-stDown':'p-stUp'}`}>
      <span className="p-eyebrowS">EL TOTAL</span>
      <h3>{net>=0?`Vendiste ${money(sold)} y te quedaron ${money(net)}`:`Vendiste ${money(sold)} y perdiste ${money(-net)}`}</h3>
      {share!==null&&share>0&&<p>{`Te quedó el ${percent(share)} de lo que vendiste.`}</p>}
      {best&&<p>{`Tu mejor mes fue ${inText(best.month)}: ganaste ${money(best.net)}.`}</p>}
      {worst&&<p>{`El más flojo fue ${inText(worst.month)}: perdiste ${money(-worst.net)}.`}</p>}
    </div>
    <div className="p-card p-stChartCard">
      <div className="p-cardHead"><div><span className="p-eyebrowS">GANANCIA DE CADA MES</span><h3>Tocá un mes para ver su detalle</h3></div></div>
      <div className="p-stChart" style={{gridTemplateColumns:`repeat(${results.length},minmax(0,1fr))`}}>{results.map(item=><button type="button" key={item.month} className={`p-stBar ${item.net<0?'p-stLoss':''}`} onClick={()=>onOpen(item.month)} aria-label={`${monthName(item.month)}: ${money(item.net)}`}>
        <span className="p-stPlot" aria-hidden="true"><i style={item.net<0?{top:`${top/range*100}%`,height:`${-item.net/range*100}%`}:{bottom:`${low/range*100}%`,height:`${item.net/range*100}%`}}/><em style={{top:`${top/range*100}%`}}/></span>
        <b className="p-mono">{money(item.net)}</b><small translate="no">{shortMonth(item.month,language)}</small>
      </button>)}</div>
      <div className="p-stList">{[...results].reverse().map(item=><button type="button" key={item.month} onClick={()=>onOpen(item.month)}><span><b>{monthName(item.month)}</b>{item.partial&&<small>En curso</small>}<small>{`Vendiste ${money(item.sold)}`}</small></span><b className={`p-mono ${item.net<0?'p-neg':'p-pos'}`}>{money(item.net)}</b></button>)}</div>
    </div>
    <div className="p-card">
      <div className="p-cardHead"><div><span className="p-eyebrowS">MES A MES</span><h3>Todos los renglones</h3></div></div>
      <div className="p-tableWrap p-stWrap" ref={wrap}><table className="p-statement p-stYear">
        <thead><tr><th>Concepto</th>{results.map(item=><th key={item.month} className="p-r"><button type="button" className="p-stOpen" translate="no" onClick={()=>onOpen(item.month)} title={monthName(item.month)}>{shortMonth(item.month,language)}</button>{item.partial&&<small className="p-stDays">En curso</small>}</th>)}<th className="p-r">Total</th></tr></thead>
        <tbody>{total.map(line=><tr key={line.key} className={`p-st-${line.kind}`}><td>{line.label}</td>
          {results.map(item=>{const amount=amountOf(item.lines,line.key);return <td key={item.month} className={`p-r p-mono${line.kind==='total'?amount<0?' p-neg':' p-pos':line.kind==='subtotal'&&amount<0?' p-neg':''}${item.missingAds&&line.key==='ads'?' p-stGap':''}`}>{empty(line.key)?'—':money(amount)}</td>;})}
          <td className={`p-r p-mono${line.kind==='total'?line.amount<0?' p-neg':' p-pos':''}`}>{empty(line.key)?'Sin cargar':<>{money(line.amount)}<small className="p-stOf">{percent(lineShare(line,sold))}</small></>}</td></tr>)}
          <tr className="p-st-count"><td>Órdenes</td>{results.map(item=><td key={item.month} className="p-r p-mono">{item.orders.toLocaleString('es-AR')}</td>)}<td className="p-r p-mono">{results.reduce((sum,item)=>sum+item.orders,0).toLocaleString('es-AR')}</td></tr>
        </tbody>
      </table></div>
      <div className="p-stNotes">
        <p>Debajo de cada total está qué parte de lo vendido representa.</p>
        {partial&&<p>El mes en curso todavía no está completo.</p>}
        {taxPending&&<p>Todavía no cargaste tus impuestos por venta: estos números no los restan.</p>}
        {gaps>0&&<p>{gaps===1?'En el mes marcado en amarillo no figura publicidad y seguramente falta: la ganancia real es menor.':'En los meses marcados en amarillo no figura publicidad y seguramente falta: la ganancia real es menor.'}</p>}
        {idle.map(item=><p key={item.month}>{`En ${inText(item.month)} no hubo ventas ni publicidad: esa pérdida son solo tus costos fijos.`}</p>)}
        {idle.length>0&&<p>Si en ese momento todavía no los pagabas, borralos en Costos y volvé a cargarlos con su fecha de inicio.</p>}
        {firstMonth&&<p>{`Empieza en ${inText(firstMonth)}, cuando tuviste tu primer movimiento.`}</p>}
      </div>
    </div>
  </>;
}
