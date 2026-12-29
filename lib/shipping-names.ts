// Forma de envío como la entiende la persona. Cada tienda (y cada app de envíos) la escribe distinto: "Envío Nube - Correo
// Argentino Clásico a domicilio" y "Correo Argentino Clasico - Envio a domicilio" son lo mismo.
const CARRIERS:Array<[RegExp,string]>=[[/correo argentino/,'Correo Argentino'],[/andreani/,'Andreani'],[/\boca\b/,'OCA'],[/moova/,'Moova'],[/mercado ?envios/,'Mercado Envíos'],[/e-?pick/,'E-Pick'],[/fast ?mail/,'Fast Mail'],[/via cargo/,'Vía Cargo'],[/\bdhl\b/,'DHL'],[/rapiboy/,'Rapiboy'],[/shipnow/,'Shipnow'],[/lujan de cuyo/,'Expreso Luján de Cuyo'],[/cabify/,'Cabify']];
const plain=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

export function shippingName(value:string|null|undefined) {
  const raw=(value||'').replace(/\s+/g,' ').trim();
  if(!raw)return null;
  const text=plain(raw),carrier=CARRIERS.find(([pattern])=>pattern.test(text))?.[1];
  const branch=/sucursal|retir[oa]|punto/.test(text),home=/domicilio|puerta/.test(text);
  if(carrier)return home?`${carrier} a domicilio`:branch?`${carrier} a sucursal`:carrier;
  if(/^(retiro|retirar|retira) (en|por) (el |la |nuestro )?(local|tienda|showroom)/.test(text))return 'Retiro en el local';
  return raw.replace(/^env[ií]o nube\s*-\s*/i,'');
}
