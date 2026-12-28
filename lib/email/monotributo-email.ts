import { APP_URL, render, type Block, type Email } from './templates';
import { monthLong, type MonotributoModel } from '../monotributo';

// Aviso de la recategorización del monotributo: solo sale cuando a la tienda le toca cambiar de categoría.
const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const pesos = (value: number) => `$ ${nf.format(Math.abs(Math.round(value)))}`;
const hello = (name: string | null) => { const first = (name || '').trim().split(/\s+/)[0]; return first ? `¡Hola, ${first}!` : '¡Hola!'; };

export function monotributoEmail(input: { ownerName: string | null; storeName: string; model: MonotributoModel; out: boolean; days: number }): Email {
  const { model, out } = input, recat = model.recats[0], due = `5 de ${monthLong(recat.month)}`;
  const when = input.days <= 0 ? 'vence hoy' : input.days === 1 ? 'vence mañana' : `vence en ${input.days} días`;
  const period = `${monthLong(recat.firstCounted)} de ${recat.firstCounted.slice(0, 4)} a ${monthLong(recat.lastCounted)} de ${recat.lastCounted.slice(0, 4)}`;
  const title = out ? 'Pasaste el tope del monotributo' : recat.change === 'up' ? `Te toca la categoría ${recat.category} del monotributo` : `Podés bajar a la categoría ${recat.category} del monotributo`;
  const rows: Array<[string, string]> = [[`Vendiste de ${period}`, pesos(recat.value)], [`Tope de tu categoría ${model.category}`, pesos(model.cap)]];
  if (!out && recat.fee !== null) rows.push([`Cuota de la categoría ${recat.category}`, `${pesos(recat.fee)} por mes`], [recat.change === 'up' ? 'Pagarías de más' : 'Pagarías de menos', `${pesos(recat.feeDiff || 0)} por mes`]);
  const blocks: Block[] = [{ kind: 'p', text: `Según las ventas de ${input.storeName} que tiene Rentia, ${out ? 'pasaste el tope más alto del monotributo' : recat.change === 'up' ? `pasaste el tope de la categoría ${model.category}` : `te alcanza con una categoría más baja que la ${model.category}`}.` }, { kind: 'rows', rows }];
  blocks.push(out ? { kind: 'box', tone: 'info', title: 'Qué hacer', text: 'Hablá hoy con tu contador: te corresponde pasar al régimen general.' }
    : { kind: 'box', tone: 'info', title: `El trámite es hasta el ${due}`, text: 'Se hace en ARCA con tu clave fiscal, en Monotributo › Recategorización.' });
  return { subject: out ? `${title}: hablalo con tu contador` : `${title}: el trámite ${when}`, ...render({
    preheader: `La recategorización es hasta el ${due}.`, eyebrow: 'Monotributo', title, greeting: hello(input.ownerName), blocks,
    cta: { label: 'Ver mi monotributo', url: `${APP_URL}/panel?section=monotributo` },
    note: 'Es una estimación con las ventas que tiene Rentia y los topes vigentes de ARCA: revisala con tu contador antes de hacer el trámite.',
  }) };
}
