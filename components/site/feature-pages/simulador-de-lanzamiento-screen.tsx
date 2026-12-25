'use client';

// Pantalla que se puede tocar de la página "Simulador de lanzamiento". Datos ilustrativos; la
// cuenta es la misma del panel (lib/launch-simulator) con tasas de ejemplo de cada canal.
import './simulador-de-lanzamiento.css';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { priceForMargin, simulateLaunch, type ChannelRates, type SimulationInput } from '../../../lib/launch-simulator';

type ChannelKey = 'tiendanube' | 'mercadolibre';
// Tasas de ejemplo "de los últimos 60 días" de una tienda de cosmética.
const CHANNELS: Record<ChannelKey, { label: string; rates: ChannelRates }> = {
  tiendanube: { label: 'Tiendanube', rates: { commissionRate: 0.065, taxRate: 0.03, otherRate: 0, shippingPerOrder: 4200, marginBeforeAds: 0.36, orders: 412 } },
  mercadolibre: { label: 'Mercado Libre', rates: { commissionRate: 0.145, taxRate: 0.03, otherRate: 0, shippingPerOrder: 5600, marginBeforeAds: 0.24, orders: 538 } },
};
const PRESETS = [
  { id: 'combo', name: 'Combo rutina de noche', short: 'el combo', detail: 'Sérum vitamina C + Crema niacinamida', price: 39800, cost: 16000, discount: 15 },
  { id: 'serum', name: 'Sérum retinol 30 ml', short: 'el sérum', detail: 'Producto nuevo', price: 27500, cost: 10400, discount: 0 },
  { id: 'kit', name: 'Kit regalo fiestas', short: 'el kit', detail: '3 productos + caja', price: 54900, cost: 23800, discount: 10 },
] as const;
type Preset = (typeof PRESETS)[number];
type Scenario = { id: number; name: string; channel: ChannelKey; input: SimulationInput };

const money = (value: number) => `${value < 0 ? '−\u00a0' : ''}$\u00a0${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const pct = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1).replace('.', ',')} %`;
const pts = (value: number) => Math.abs(value * 100).toFixed(1).replace('.', ',');
const ratio = (value: number | null) => value === null ? '—' : `${value.toFixed(2).replace('.', ',')}x`;
const steps = (value: number) => Math.round(value / 100) * 100;

export default function LaunchDemo() {
  const [preset, setPreset] = useState<Preset>(PRESETS[0]);
  const [channel, setChannel] = useState<ChannelKey>('tiendanube');
  const [price, setPrice] = useState<number>(PRESETS[0].price);
  const [discount, setDiscount] = useState<number>(PRESETS[0].discount);
  const [freeShipping, setFreeShipping] = useState(true);
  const [surcharge, setSurcharge] = useState(0);
  const [target, setTarget] = useState(40);
  const [saved, setSaved] = useState<Scenario[]>([{ id: 1, name: 'Combo rutina de noche', channel: 'tiendanube', input: { price: 39800, unitCost: 16000, discount: 0, freeShipping: true, installmentSurcharge: 0 } }]);

  const choose = (item: Preset) => { setPreset(item); setPrice(item.price); setDiscount(item.discount); };
  const input: SimulationInput = { price, unitCost: preset.cost, discount, freeShipping, installmentSurcharge: surcharge };
  const { label, rates } = CHANNELS[channel];
  const result = simulateLaunch(input, rates);
  const targetPrice = priceForMargin(target / 100, input, rates);
  const reachesTarget = result.margin !== null && result.margin >= target / 100;
  const compare = (Object.keys(CHANNELS) as ChannelKey[]).map(key => ({ key, sim: simulateLaunch(input, CHANNELS[key].rates) })).sort((a, b) => b.sim.profit - a.sim.profit);
  const state = result.profit <= 0 ? ['Pierde plata', 'r'] : (result.vsAverage ?? 0) < 0 ? ['Debajo de tu promedio', 'a'] : ['Arriba de tu promedio', 'g'];
  const save = () => setSaved(current => [{ id: Math.max(0, ...current.map(item => item.id)) + 1, name: preset.name, channel, input }, ...current].slice(0, 5));
  const priceText = discount ? `Con ${discount} % de descuento, ` : 'A este precio, ';

  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Simulador de lanzamiento</b><span>Antes de publicarlo</span>
      <div className="pnSeg" role="group" aria-label="Canal">{(Object.keys(CHANNELS) as ChannelKey[]).map(key => <button type="button" key={key} className={channel === key ? 'on' : ''} aria-pressed={channel === key} onClick={() => setChannel(key)}>{CHANNELS[key].label}</button>)}</div>
    </div>
    <div className="slPick" role="group" aria-label="Producto o combo de ejemplo">{PRESETS.map(item => <button type="button" key={item.id} className={preset.id === item.id ? 'on' : ''} onClick={() => choose(item)} aria-pressed={preset.id === item.id}><b>{item.name}</b><small>{item.detail}</small></button>)}</div>

    <p className="pnHurt">{result.profit <= 0
      ? <><b>Así pierde plata:</b> cada venta te cuesta {money(-result.profit)}. {targetPrice ? <>Para ganar {target} % tendría que salir {money(targetPrice)} de lista.</> : 'Con estos costos no llega a ese margen.'}</>
      : (result.vsAverage ?? 0) < 0
        ? <><b>{priceText}{preset.short} te deja {pct(result.margin)}:</b> {pts(result.vsAverage ?? 0)} puntos menos que tu promedio en {label} ({pct(rates.marginBeforeAds)}). {!reachesTarget && targetPrice ? <>Para ganar {target} %{discount ? ' con ese descuento' : ''}, el precio de lista tendría que ser {money(targetPrice)}.</> : <>Podés pagar hasta {money(result.maxCpa)} de publicidad por venta antes de perder plata.</>}</>
        : <><b>{priceText}{preset.short} te deja {pct(result.margin)} en {label}:</b> {pts(result.vsAverage ?? 0)} puntos arriba de tu promedio. Podés pagar hasta {money(result.maxCpa)} de publicidad por venta antes de perder plata.</>}</p>

    <div className="slGrid">
      <div className="slPanel">
        <span className="slLabel">{preset.name} · costo {money(preset.cost)}</span>
        <div className="slField"><div><span>Precio de venta</span><b>{money(price)}</b></div><input type="range" aria-label="Precio de venta" min={steps(preset.price * 0.5)} max={steps(preset.price * 1.6)} step={100} value={price} onChange={event => setPrice(Number(event.target.value))}/></div>
        <div className="slField"><div><span>Descuento de lanzamiento</span><b>{discount} %</b></div><input type="range" aria-label="Descuento de lanzamiento" min={0} max={40} step={5} value={discount} onChange={event => setDiscount(Number(event.target.value))}/></div>
        <div className="slField"><div><span>Recargo por cuotas sin interés</span><b>{surcharge} %</b></div><input type="range" aria-label="Recargo por cuotas sin interés" min={0} max={15} step={1} value={surcharge} onChange={event => setSurcharge(Number(event.target.value))}/><small>Solo si vas a dar más cuotas que de costumbre: las de siempre ya están en tus comisiones.</small></div>
        <div className="slInline"><span>Envío gratis</span><div className="pnSeg" role="group" aria-label="Envío gratis">{([[true, 'Sí'], [false, 'No']] as const).map(([value, text]) => <button type="button" key={text} className={freeShipping === value ? 'on' : ''} aria-pressed={freeShipping === value} onClick={() => setFreeShipping(value)}>{text}</button>)}</div></div>
        <p className="slRates">Tasas de {label} en los últimos 60 días ({rates.orders.toLocaleString('es-AR')} órdenes): comisiones {pct(rates.commissionRate)}, impuestos {pct(rates.taxRate)}{freeShipping ? `, envío promedio ${money(rates.shippingPerOrder)}` : ''}.</p>
      </div>

      <div className="slPanel">
        <div className="slKpis">
          <div><small>Ganancia por venta</small><b className={result.profit < 0 ? 'neg' : 'pos'}>{money(result.profit)}</b><i className={`pnState ${state[1]}`}>{state[0]}</i></div>
          <div><small>Margen</small><b>{pct(result.margin)}</b>{result.vsAverage !== null && <em>{result.vsAverage >= 0 ? '+' : '−'}{pts(result.vsAverage)} pts vs tu promedio</em>}</div>
          <div><small>Máximo en publicidad por venta</small><b>{money(result.maxCpa)}</b></div>
          <div><small>ROAS de equilibrio</small><b>{result.profit > 0 ? ratio(result.breakEvenRoas) : '—'}</b><em>{result.profit > 0 ? 'lo mínimo para no perder' : 'No deja margen'}</em></div>
        </div>
        <ul className="slLines">
          <li><span>Precio{discount ? ` con ${discount} % de descuento` : ''}</span><b>{money(result.price)}</b></li>
          {result.lines.map(line => <li key={line.key}><span>{line.label}</span><b>{money(line.amount)}</b></li>)}
          <li className="total"><span>Te queda antes de publicidad</span><b className={result.profit < 0 ? 'neg' : ''}>{money(result.profit)}</b></li>
        </ul>
        <div className="slTarget">
          <div><span>¿Qué precio de lista necesito para ganar {target} %?</span><b>{targetPrice ? money(targetPrice) : 'No llega'}</b></div>
          <input type="range" min={10} max={60} step={5} value={target} onChange={event => setTarget(Number(event.target.value))} aria-label="Margen que buscás"/>
        </div>
        <div className="slCompare"><span className="slLabel">Si lo vendés en…</span>
          {compare.map(({ key, sim }, index) => <div key={key} className="slCompareRow"><span>{CHANNELS[key].label}{sim.profit <= 0 ? <i className="pnState r">Pierde</i> : index === 0 ? <i className="pnState g">Te deja más</i> : null}</span><b className={sim.profit < 0 ? 'neg' : ''}>{money(sim.profit)}</b><small>{pct(sim.margin)}</small></div>)}
        </div>
        <button type="button" className="slSave" onClick={save}><Plus aria-hidden="true"/>Guardar escenario</button>
      </div>
    </div>

    <div className="slSaved">
      <span className="slLabel">Escenarios guardados</span>
      <div className="slSavedRow head"><span>Escenario</span><span>Canal</span><span>Precio</span><span>Ganancia</span><span>Margen</span><span>ROAS eq.</span></div>
      {saved.map(item => { const sim = simulateLaunch(item.input, CHANNELS[item.channel].rates); return <div key={item.id} className="slSavedRow">
        <span><b>{item.name}</b><small>{item.input.discount ? `${item.input.discount} % off · ` : 'Sin descuento · '}{item.input.freeShipping ? 'envío gratis' : 'envío a cargo del cliente'}</small></span>
        <span>{CHANNELS[item.channel].label}</span><span>{money(sim.price)}</span><span className={sim.profit < 0 ? 'neg' : ''}>{money(sim.profit)}</span><span>{pct(sim.margin)}</span><span>{sim.profit > 0 ? ratio(sim.breakEvenRoas) : '—'}</span>
      </div>; })}
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. En Rentia, las comisiones, los impuestos y el envío salen de tus ventas reales de los últimos 60 días en cada canal.</small>
  </div>;
}
