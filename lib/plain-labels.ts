// Textos para personas en vez de códigos o números crudos: nombres de productos de una orden,
// nombres de campañas sin la parte que se repite, códigos de Mercado Libre y días de stock.

// Productos de una orden: todos los nombres, sin repetir, separados por " + ".
export function itemNames(items:Array<{name:string}>) {
  return [...new Set(items.map(item=>item.name.trim()).filter(Boolean))].join(' + ');
}

// "1 unidad" / "3 unidades" (vacío si no hay cantidades).
export function unitsLabel(items:Array<{quantity:number}>) {
  const units=items.reduce((sum,item)=>sum+(Number.isFinite(Number(item.quantity))?Number(item.quantity):0),0);
  if(units<=0)return '';
  const shown=Number.isInteger(units)?units.toLocaleString('es-AR'):units.toLocaleString('es-AR',{maximumFractionDigits:2});
  return `${shown} ${units===1?'unidad':'unidades'}`;
}

// Campañas que empiezan igual ("[NATURAE] DEOS | Advantage+ Ventas | AR | Oct26"): lo que comparten
// todas va una sola vez arriba y cada fila muestra lo que la distingue. Se corta por " | ".
// Con una sola campaña, o si no comparten nada, no se agrupa.
export function splitCampaignNames(names:string[]) {
  const parts=names.map(name=>name.split('|').map(part=>part.trim()).filter(Boolean));
  let shared=0;
  if(names.length>1&&parts.every(list=>list.length>1)) {
    const shortest=Math.min(...parts.map(list=>list.length));
    // Siempre queda al menos un tramo propio en cada nombre.
    while(shared<shortest-1&&parts.every(list=>list[shared].toLowerCase()===parts[0][shared].toLowerCase()))shared++;
  }
  const prefix=shared?parts[0].slice(0,shared).join(' '):'';
  const rows=names.map((full,index)=>{
    if(!shared)return {full,name:full,tail:''};
    const own=parts[index].slice(shared);
    return {full,name:own[0],tail:own.slice(1).join(' · ')};
  });
  return {prefix,rows};
}

// Canales sin nada en el período (ni órdenes, ni facturación, ni reembolsos, ni publicidad): se juntan
// en una línea. Si todos están vacíos no se esconde ninguno (la tabla no queda vacía).
type ChannelActivity={orders:number;revenue:number;netRevenue?:number;refundLoss?:number;refundPending?:number;adSpend?:number};
export function idleChannelRows<T extends ChannelActivity>(channels:T[]):T[] {
  const idle=channels.filter(c=>!c.orders&&!c.revenue&&!c.netRevenue&&!c.refundLoss&&!c.refundPending&&!c.adSpend);
  return idle.length===channels.length?[]:idle;
}

// Qué parte de lo vendido es un monto, en % (null si no hubo ventas).
export function shareOfSales(value:number,revenue:number) {
  return revenue>0&&Number.isFinite(value)?value/revenue*100:null;
}

// "A", "A y B", "A, B y C".
export function listJoin(items:string[]) {
  return items.length>1?`${items.slice(0,-1).join(', ')} y ${items[items.length-1]}`:items[0]||'';
}

// Tipo de publicación de Mercado Libre.
export function meliListingLabel(code:string|null|undefined) {
  if(!code)return '';
  return ({gold_pro:'Premium (cuotas sin interés)',gold_premium:'Premium (cuotas sin interés)',gold_special:'Clásica',gold:'Oro',silver:'Plata',bronze:'Bronce',free:'Gratuita'} as Record<string,string>)[code]||'Otro tipo de publicación';
}

// Cómo se despacha en Mercado Libre (logistic_type).
export function meliLogisticLabel(code:string|null|undefined) {
  if(!code)return '';
  return ({
    xd_drop_off:'lo llevás a un punto de despacho',
    drop_off:'lo llevás al correo',
    cross_docking:'Mercado Libre lo retira por tu depósito',
    fulfillment:'Full: lo envía Mercado Libre desde su depósito',
    self_service:'Flex: lo entregás vos',
    custom:'envío propio',
    not_specified:'envío a acordar',
    default:'envío a cargo tuyo',
  } as Record<string,string>)[code]||'otro tipo de envío';
}

// Días de stock al ritmo de venta del período, en palabras. overstock: más de un año de stock.
export function stockDuration(days:number|null|undefined) {
  if(days===null||days===undefined||!Number.isFinite(days)||days<0)return null;
  if(days>=365) {
    const years=Math.floor(days/365);
    return {text:years>=10?'más de 10 años de stock':years===1?'más de 1 año de stock':`más de ${years} años de stock`,overstock:true};
  }
  if(days>=60)return {text:`te alcanza para unos ${Math.round(days/30)} meses`,overstock:false};
  if(days>=14)return {text:`te alcanza para unas ${Math.round(days/7)} semanas`,overstock:false};
  if(days<1)return {text:'te alcanza para menos de 1 día',overstock:false};
  const whole=Math.floor(days);
  return {text:whole===1?'te alcanza para 1 día':`te alcanza para ${whole} días`,overstock:false};
}

// Fecha corta en un renglón: "20 may 2026" (sin "de"). day: AAAA-MM-DD.
export function compactDate(day:string,locale='es-AR') {
  const time=Date.parse(`${day.slice(0,10)}T12:00:00Z`);
  if(Number.isNaN(time))return day;
  const parts=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).formatToParts(new Date(time));
  const get=(type:string)=>parts.find(part=>part.type===type)?.value||'';
  return `${get('day')} ${get('month').replace(/\.$/,'')} ${get('year')}`;
}

// Precio para un campo de texto con separador de miles y coma decimal: 59796 → "59.796", 51802.4 → "51.802,4".
export function priceInputText(value:number) {
  const cents=Math.round(value*100)/100;
  return cents.toLocaleString('es-AR',{minimumFractionDigits:0,maximumFractionDigits:2});
}

// Lo que alguien escribe en un campo de plata o de porcentaje: «51.802,4», «51802,4» y «51802.4» valen lo mismo.
// Un solo punto con una o dos cifras atrás es decimal; con tres, es de miles.
export function amountFromText(text:string) {
  const clean=text.replace(/[^\d.,]/g,'');
  if(!clean.includes(',')&&/^\d*\.\d{1,2}$/.test(clean))return Number(clean)||0;
  return Number(clean.replace(/\./g,'').replace(',','.'))||0;
}
