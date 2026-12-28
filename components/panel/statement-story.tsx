import type { ChangeStory } from '../../lib/statement-view';
import { percent } from '../../lib/statement-print';

type Money=(value:number)=>string;
// «El costo que más cambió: la publicidad subió $ 975.089 (de $ 391.719 a $ 1.366.808).» Frases enteras: así se traducen bien.
const COSTS:Record<string,(up:boolean,difference:string,before:string,now:string)=>string>={
  refunds:(up,d,a,b)=>up?`El costo que más cambió: las devoluciones subieron ${d} (de ${a} a ${b}).`:`El costo que más cambió: las devoluciones bajaron ${d} (de ${a} a ${b}).`,
  productCost:(up,d,a,b)=>up?`El costo que más cambió: los productos subieron ${d} (de ${a} a ${b}).`:`El costo que más cambió: los productos bajaron ${d} (de ${a} a ${b}).`,
  shipping:(up,d,a,b)=>up?`El costo que más cambió: los envíos subieron ${d} (de ${a} a ${b}).`:`El costo que más cambió: los envíos bajaron ${d} (de ${a} a ${b}).`,
  commissions:(up,d,a,b)=>up?`El costo que más cambió: las comisiones subieron ${d} (de ${a} a ${b}).`:`El costo que más cambió: las comisiones bajaron ${d} (de ${a} a ${b}).`,
  taxes:(up,d,a,b)=>up?`El costo que más cambió: los impuestos subieron ${d} (de ${a} a ${b}).`:`El costo que más cambió: los impuestos bajaron ${d} (de ${a} a ${b}).`,
  additional:(up,d,a,b)=>up?`El costo que más cambió: los otros costos subieron ${d} (de ${a} a ${b}).`:`El costo que más cambió: los otros costos bajaron ${d} (de ${a} a ${b}).`,
  ads:(up,d,a,b)=>up?`El costo que más cambió: la publicidad subió ${d} (de ${a} a ${b}).`:`El costo que más cambió: la publicidad bajó ${d} (de ${a} a ${b}).`,
  fixed:(up,d,a,b)=>up?`El costo que más cambió: los costos fijos subieron ${d} (de ${a} a ${b}).`:`El costo que más cambió: los costos fijos bajaron ${d} (de ${a} a ${b}).`,
};
// Solo la frase del costo que más cambió: la usa también Informes.
export const costSentence=(cost:ChangeStory['cost'],money:Money)=>cost?COSTS[cost.key]?.(cost.up,money(cost.difference),money(cost.before),money(cost.now))||null:null;
const shortName=(month:string)=>new Intl.DateTimeFormat('es-AR',{month:'long',timeZone:'UTC'}).format(new Date(`${month}-01T12:00:00Z`));

function sold(value:number,month:string,sameDays:boolean,money:Money) {
  const amount=money(Math.abs(value));
  if(!value)return sameDays?`Vendiste lo mismo que en los mismos días de ${month}`:`Vendiste lo mismo que en ${month}`;
  if(sameDays)return value>0?`Vendiste ${amount} más que en los mismos días de ${month}`:`Vendiste ${amount} menos que en los mismos días de ${month}`;
  return value>0?`Vendiste ${amount} más que en ${month}`:`Vendiste ${amount} menos que en ${month}`;
}
function kept(net:number,before:number,money:Money) {
  const change=money(Math.abs(net-before));
  if(net>=0&&before<0)return `Pasaste de perder ${money(-before)} a ganar ${money(net)}.`;
  if(net<0&&before>=0)return `Pasaste de ganar ${money(before)} a perder ${money(-net)}.`;
  if(net===before)return 'Tu ganancia quedó igual.';
  return net<0?(net<before?`Perdiste ${change} más.`:`Perdiste ${change} menos.`):net>before?`Ganaste ${change} más.`:`Ganaste ${change} menos.`;
}

// Qué cambió contra el mes anterior, en pocas frases: cuánto vendiste, cuánto te quedó y qué lo explica.
export default function StatementStory({story,month,sameDays,net,netBefore,estimated,money}:{story:ChangeStory;month:string;sameDays:boolean;net:number;netBefore:number;estimated:boolean;money:Money}) {
  const {cost,keptNow,keptBefore}=story;
  return <div className={`p-card p-stStory ${story.profit<0?'p-stDown':story.profit>0?'p-stUp':''}`}>
    <span className="p-eyebrowS">QUÉ CAMBIÓ</span>
    <h3>{sold(story.revenue,shortName(month),sameDays,money)}</h3>
    <p className="p-stKept">{kept(net,netBefore,money)}</p>
    {cost&&<p>{costSentence(cost,money)}</p>}
    {keptNow!==null&&keptBefore!==null&&keptNow>0&&keptBefore>0&&<p>{`Te quedó el ${percent(keptNow)} de lo que vendiste; antes, el ${percent(keptBefore)}.`}</p>}
    {estimated&&<p>Incluye los impuestos estimados.</p>}
  </div>;
}
