'use client';

// Pantalla que se puede tocar de la página "Simulador de lanzamiento": la pestaña «Producto nuevo» de
// Simuladores (components/panel/launch-simulator.tsx). Datos ilustrativos; las cuentas son las mismas del
// panel (lib/launch-simulator). Las tarifas de Mercado Libre son de ejemplo: en Rentia las da Mercado Libre.
import './simulador-de-lanzamiento.css';
import { useState } from 'react';
import Link from 'next/link';
import { finalPrice, launchPlan, priceForMargin, simulateLaunch, simulateMeliLaunch, type ChannelRates, type SimulationInput } from '../../../lib/launch-simulator';
import { rangeFill } from './range-fill';

type ChannelKey = 'tiendanube' | 'mercadolibre';
const TAX_RATE = 0.03;
const THRESHOLD = 33000;
const LABELS: Record<ChannelKey, string> = { tiendanube: 'Tiendanube', mercadolibre: 'Mercado Libre' };
const ADS: Record<ChannelKey, number> = { tiendanube: 5200, mercadolibre: 2100 };
// Promedios de ejemplo de Tiendanube en los últimos 60 días de una tienda de cosmética.
const STORE: ChannelRates = { commissionRate: 0.065, taxRate: TAX_RATE, otherRate: 0, shippingPerOrder: 4200, marginBeforeAds: null, orders: 412 };
const PAY = [['average', 'Como siempre', 0.065], ['transfer', 'Transferencia o efectivo', 0.021], ['1', '1 pago', 0.058], ['3', '3 cuotas', 0.112]] as const;
type PayKey = (typeof PAY)[number][0];
type MeliType = 'Clásica' | 'Premium';
const MELI_FEE: Record<MeliType, number> = { Clásica: 14.5, Premium: 29.5 };

type Item = { name: string; quantity: number; cost: number; price: number };
const SERUM: Item = { name: 'Sérum vitamina C 30 ml', quantity: 1, cost: 9200, price: 24800 };
const CREAM: Item = { name: 'Crema niacinamida 50 g', quantity: 1, cost: 6800, price: 22000 };
const PRESETS: { id: string; name: string; detail: string; price: number; items: Item[] }[] = [
  { id: 'combo', name: 'Combo rutina de noche', detail: 'Sérum + crema', price: 39800, items: [SERUM, CREAM] },
  { id: 'retinol', name: 'Sérum retinol 30 ml', detail: 'Producto nuevo', price: 27500, items: [{ name: 'Sérum retinol 30 ml', quantity: 1, cost: 10400, price: 27500 }] },
  { id: 'kit', name: 'Kit regalo fiestas', detail: '3 productos', price: 49900, items: [SERUM, CREAM, { name: 'Agua micelar 400 ml', quantity: 1, cost: 5200, price: 9900 }] },
];
type Scenario = { id: number; name: string; items: Item[]; channel: ChannelKey; price: number; discount: number; freeShipping: boolean; pay: PayKey; type: MeliType; adsOn: boolean; ads: number };
const START: Scenario = { id: 1, name: PRESETS[0].name, items: PRESETS[0].items, channel: 'tiendanube', price: 39800, discount: 0, freeShipping: true, pay: 'average', type: 'Clásica', adsOn: true, ads: ADS.tiendanube };

const money = (value: number) => `${Math.round(value) < 0 ? '−\u00a0' : ''}$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const pct = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1).replace('.', ',')} %`;
const steps = (value: number) => Math.round(value / 100) * 100;
const costOf = (items: Item[]) => items.reduce((sum, item) => sum + item.cost * item.quantity, 0);

// Tarifa de ejemplo de Mercado Libre: desde el monto obligatorio el envío lo pagás vos; debajo hay costo fijo.
function meliSide(price: number, type: MeliType, free: boolean) {
  const mandatoryFree = price >= THRESHOLD, freeShipping = mandatoryFree || free, fixedFee = mandatoryFree ? 0 : price < 15000 ? 1115 : price < 25000 ? 2300 : 2810;
  return { price, saleFee: price * MELI_FEE[type] / 100 + fixedFee, percentage: MELI_FEE[type], fixedFee, freeShipping, mandatoryFree, shipping: freeShipping ? 5600 : 0, shippingKnown: true, billableWeight: null };
}
function simulate(row: Scenario, channel: ChannelKey = row.channel) {
  const input: SimulationInput = { price: row.price, unitCost: costOf(row.items), discount: row.discount, freeShipping: row.freeShipping, installmentSurcharge: 0, adCost: row.adsOn ? channel === row.channel ? row.ads : ADS[channel] : 0 };
  if (channel === 'mercadolibre') return simulateMeliLaunch(input, meliSide(finalPrice(input), row.type, row.freeShipping), STORE);
  return simulateLaunch(input, ratesFor(row, channel));
}
const ratesFor = (row: Scenario, channel: ChannelKey) => ({ ...STORE, commissionRate: channel === row.channel ? PAY.find(option => option[0] === row.pay)![2] : STORE.commissionRate });
// En Mercado Libre la tarifa cambia con el precio: se prueba de a $ 100 hasta llegar al margen.
function priceFor(row: Scenario, margin: number) {
  if (row.channel === 'tiendanube') return priceForMargin(margin, { price: row.price, unitCost: costOf(row.items), discount: row.discount, freeShipping: row.freeShipping, installmentSurcharge: 0, adCost: row.adsOn ? row.ads : 0 }, ratesFor(row, row.channel));
  for (let price = steps(costOf(row.items)); price < 600000; price += 100) if ((simulate({ ...row, price }).marginAfterAds ?? -1) >= margin) return price;
  return null;
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <div className="pnSeg" role="group" aria-label={label}>{([[true, 'Sí'], [false, 'No']] as const).map(([option, text]) => <button type="button" key={text} className={value === option ? 'on' : ''} aria-pressed={value === option} onClick={() => onChange(option)}>{text}</button>)}</div>;
}

export default function LaunchDemo() {
  const [row, setRow] = useState<Scenario>(START);
  const [preset, setPreset] = useState('combo');
  const [target, setTarget] = useState(30);
  const [units, setUnits] = useState(100);
  const [extra, setExtra] = useState(120000);
  const [saved, setSaved] = useState<Scenario[]>([START, { ...START, id: 2, name: 'Combo con 15 % de descuento', discount: 15 }]);
  const change = (next: Partial<Scenario>) => setRow(current => ({ ...current, ...next }));

  const choose = (item: (typeof PRESETS)[number]) => { setPreset(item.id); change({ name: item.name, items: item.items, price: item.price, discount: 0 }); };
  const quantity = (name: string, step: number) => change({ items: row.items.map(item => item.name === name ? { ...item, quantity: Math.min(9, Math.max(1, item.quantity + step)) } : item) });
  const save = () => setSaved(current => [{ ...row, id: Math.max(0, ...current.map(item => item.id)) + 1 }, ...current].slice(0, 5));

  const isMeli = row.channel === 'mercadolibre', unitCost = costOf(row.items), separate = row.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const result = simulate(row), mandatory = isMeli && result.price >= THRESHOLD, final = result.profitAfterAds;
  const targetPrice = priceFor(row, target / 100);
  const launch = launchPlan({ units, extra }, unitCost, final);
  const compare = (Object.keys(LABELS) as ChannelKey[]).map(key => ({ key, sim: simulate(row, key) })).sort((a, b) => b.sim.profit - a.sim.profit);
  const base = PRESETS.find(item => item.id === preset)?.price ?? row.price;

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Simuladores</b><span>Últimos 60 días</span>
      <div className="slTabs"><span aria-current="page">Producto nuevo</span><Link href="/producto/simulador-de-precio">Cambiar un precio</Link></div>
    </div>
    <div className="slPick" role="group" aria-label="Producto o combo de ejemplo">{PRESETS.map(item => <button type="button" key={item.id} className={preset === item.id ? 'on' : ''} onClick={() => choose(item)} aria-pressed={preset === item.id}><b>{item.name}</b><small>{item.detail}</small></button>)}</div>

    <div className="slGrid">
      <div className="slPanel">
        <span className="slLabel">Producto nuevo o combo</span>
        <ul className="slItems">{row.items.map(item => <li key={item.name}><span>{item.name}<small>Costo {money(item.cost)}</small></span><div><button type="button" onClick={() => quantity(item.name, -1)} disabled={item.quantity <= 1} aria-label={`Una unidad menos de ${item.name}`}>−</button><b>{item.quantity}</b><button type="button" onClick={() => quantity(item.name, 1)} aria-label={`Una unidad más de ${item.name}`}>+</button></div></li>)}</ul>
        <div className="slInline"><span>Costo por unidad</span><b>{money(unitCost)}</b></div>
        <div className="slField"><div><span>Precio de venta</span><b>{money(row.price)}</b></div><input type="range" aria-label="Precio de venta" min={steps(base * 0.5)} max={steps(base * 1.6)} step={100} value={row.price} onChange={event => change({ price: Number(event.target.value) })} style={rangeFill(row.price, steps(base * 0.5), steps(base * 1.6))}/>{separate > row.items[0].price && <small>Por separado valen {money(separate)}.</small>}</div>
        <div className="slInline"><span>Canal</span><div className="pnSeg" role="group" aria-label="Canal">{(Object.keys(LABELS) as ChannelKey[]).map(key => <button type="button" key={key} className={row.channel === key ? 'on' : ''} aria-pressed={row.channel === key} onClick={() => change({ channel: key, pay: 'average', ads: ADS[key] })}>{LABELS[key]}</button>)}</div></div>
        <div className="slField"><div><span>Descuento de lanzamiento</span><b>{row.discount} %</b></div><input type="range" aria-label="Descuento de lanzamiento" min={0} max={40} step={5} value={row.discount} onChange={event => change({ discount: Number(event.target.value) })} style={rangeFill(row.discount, 0, 40)}/></div>
        {isMeli
          ? <div className="slInline"><span>Tipo de publicación</span><div className="pnSeg" role="group" aria-label="Tipo de publicación">{(Object.keys(MELI_FEE) as MeliType[]).map(type => <button type="button" key={type} className={row.type === type ? 'on' : ''} aria-pressed={row.type === type} onClick={() => change({ type })}>{type}</button>)}</div><small>Premium cobra más, pero ofrece cuotas sin interés.</small></div>
          : <div className="slField"><div><label htmlFor="sl-pay">Cómo te pagan</label></div><select id="sl-pay" value={row.pay} onChange={event => change({ pay: event.target.value as PayKey })}>{PAY.map(([key, label, rate]) => <option key={key} value={key}>{label} · {pct(rate)}</option>)}</select></div>}
        <div className="slInline"><span>Envío gratis</span>{mandatory ? <b>Sí, es obligatorio</b> : <Toggle label="Envío gratis" value={row.freeShipping} onChange={freeShipping => change({ freeShipping })}/>}<small>{mandatory ? `Mercado Libre lo exige desde ${money(THRESHOLD)}.` : !row.freeShipping ? 'Lo paga el cliente.' : isMeli ? `Lo pagás vos: ${money(5600)}.` : `Envío promedio: ${money(STORE.shippingPerOrder)}`}</small></div>
        <div className="slInline"><span>Restar la publicidad</span><Toggle label="Restar la publicidad" value={row.adsOn} onChange={adsOn => change({ adsOn })}/></div>
        {row.adsOn && <div className="slField"><div><span>Publicidad por venta</span><b>{money(row.ads)}</b></div><input type="range" aria-label="Publicidad por venta" min={0} max={20000} step={100} value={row.ads} onChange={event => change({ ads: Number(event.target.value) })} style={rangeFill(row.ads, 0, 20000)}/><small>En los últimos 60 días gastaste {money(ADS[row.channel])} por cada venta.</small></div>}
      </div>

      <div className="slPanel">
        <span className="slLabel">Resultado</span>
        <div className={`slVerdict${final > 0 ? '' : ' bad'}`} aria-live="polite">
          <b>{final > 0 ? 'Ganás' : 'Perdés'} {money(Math.abs(final))} por venta</b>
          <p>{result.profit <= 0 ? 'Pierde plata aunque no hagas publicidad: subí el precio o bajá el costo.' : !result.ads ? 'Es sin contar la publicidad.' : final > 0 ? `Ya restamos ${money(result.ads)} de publicidad.` : `Sin publicidad te quedan ${money(result.profit)}: para no perder, no gastes más que eso en publicidad por venta.`}</p>
        </div>
        <div className="slKpis">
          <div><small>Antes de la publicidad</small><b className={result.profit < 0 ? 'neg' : 'pos'}>{money(result.profit)}</b><em>{pct(result.margin)} del precio</em></div>
          <div><small>Máximo a gastar en publicidad por venta</small><b>{money(result.maxCpa)}</b><em>{result.breakEvenRoas === null ? 'No deja margen' : `ROAS de equilibrio: ${result.breakEvenRoas.toFixed(2).replace('.', ',')}x`}</em></div>
        </div>
        <ul className="slLines">
          <li><span>Precio{row.discount ? ` con ${row.discount} % de descuento` : ''}</span><b>{money(result.price)}</b></li>
          {result.lines.map(line => <li key={line.key}><span>{line.key === 'taxes' ? 'Impuestos (3 %)' : line.label}</span><b>{money(line.amount)}</b></li>)}
          <li className="total"><span>Te queda</span><b className={result.profit < 0 ? 'neg' : ''}>{money(result.profit)}</b></li>
          {result.ads > 0 && <><li><span>Publicidad</span><b>{money(-result.ads)}</b></li><li className="total"><span>Después de la publicidad</span><b className={final < 0 ? 'neg' : ''}>{money(final)}</b></li></>}
        </ul>
        <div className="slTarget">
          <div><span>¿Qué precio necesito para ganar {target} %?</span><b>{targetPrice ? money(targetPrice) : 'No se puede'}</b></div>
          <input type="range" min={5} max={50} step={5} value={target} onChange={event => setTarget(Number(event.target.value))} aria-label="Margen que buscás" style={rangeFill(target, 5, 50)}/>
          <small>{result.ads > 0 ? 'Ya cuenta la publicidad por venta.' : 'Es sin contar la publicidad.'}</small>
        </div>
        <div className="slCompare"><span className="slLabel">Si lo vendés en…</span>
          {compare.map(({ key, sim }, index) => <div key={key} className="slCompareRow"><span>{LABELS[key]}{index === 0 && <i className="pnState g">Te deja más</i>}</span><b className={sim.profit < 0 ? 'neg' : ''}>{money(sim.profit)}</b><small>{pct(sim.margin)}</small></div>)}
          <small className="slHint">Es lo que te queda por venta antes de la publicidad.</small>
        </div>
        <button type="button" className="slSave" onClick={save}>Guardar escenario</button>
      </div>
    </div>

    <div className="slPanel slPlan">
      <div><span className="slLabel">Lo que vas a invertir</span><b className="slTitle">¿Cuánto tenés que vender para recuperarlo?</b></div>
      <div className="slTwo">
        <div className="slField"><div><span>Unidades que vas a comprar</span><b>{units}</b></div><input type="range" aria-label="Unidades que vas a comprar" min={10} max={500} step={10} value={units} onChange={event => setUnits(Number(event.target.value))} style={rangeFill(units, 10, 500)}/></div>
        <div className="slField"><div><span>Otros gastos del lanzamiento</span><b>{money(extra)}</b></div><input type="range" aria-label="Otros gastos del lanzamiento" min={0} max={600000} step={10000} value={extra} onChange={event => setExtra(Number(event.target.value))} style={rangeFill(extra, 0, 600000)}/><small>Fotos, muestras, envases, diseño.</small></div>
      </div>
      <div className="slKpis three">
        <div><small>Invertís</small><b>{money(launch.investment)}</b><em>{units} unidades{extra ? ' y los otros gastos' : ''}</em></div>
        <div><small>Lo recuperás vendiendo</small><b className={launch.recover === null ? 'neg' : 'pos'}>{launch.recover === null ? 'No alcanza' : `${launch.recover} unidades`}</b><em>{launch.recover === null ? 'Ni vendiendo todo recuperás la plata.' : `Es el ${pct(launch.recover / units)} de lo que comprás.`}</em></div>
        <div><small>Si vendés todo</small><b className={launch.total < 0 ? 'neg' : 'pos'}>{money(launch.total)}</b><em>{launch.total < 0 ? 'es lo que perdés' : 'es lo que ganás'}</em></div>
      </div>
    </div>

    <div className="slSaved">
      <div className="slSavedTop"><span className="slLabel">Escenarios guardados</span><small>Los ve todo tu equipo</small></div>
      <div className="slSavedRow head"><span>Escenario</span><span>Canal</span><span>Precio</span><span>Antes de publicidad</span><span>Después de publicidad</span><span>Margen</span></div>
      {saved.map(item => { const sim = simulate(item); return <div key={item.id} className="slSavedRow">
        <span><button type="button" onClick={() => { setRow(item); setPreset(PRESETS.find(option => option.items[0].name === item.items[0].name && option.items.length === item.items.length)?.id ?? preset); }}>{item.name}</button></span>
        <span>{LABELS[item.channel]}</span><span>{money(sim.price)}</span><span className={sim.profit < 0 ? 'neg' : ''}>{money(sim.profit)}</span><span className={sim.profitAfterAds < 0 ? 'neg' : ''}>{item.adsOn ? money(sim.profitAfterAds) : '—'}</span><span>{pct(sim.margin)}</span>
      </div>; })}
    </div>
    <small className="pnNote">Vista ilustrativa con datos y tarifas de ejemplo. En Rentia, las comisiones y el envío de tu tienda salen de tus ventas de los últimos 60 días, y los de Mercado Libre los da Mercado Libre en el momento. Simular no publica nada.</small>
  </div>;
}
