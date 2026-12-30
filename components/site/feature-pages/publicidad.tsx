// Página "Meta, Google y TikTok Ads" con la plantilla nueva. Los números son ilustrativos; lo que dice
// de Rentia está revisado contra el panel (lib/ad-tabs.ts, components/panel/campaign-profit.tsx,
// ad-breakeven.tsx, spend-pace.tsx, platform-ads.tsx y manual-ad-spend.tsx).
import type { ReactNode } from 'react';
import PublicidadScreen from './publicidad-screen';
import type { FeaturePageData } from './types';

const PACE = [36, 39, 41, 38, 35, 40, 44, 47, 46, 48, 45, 39, 41, 47];

export const publicidadPage: FeaturePageData = {
  slug: 'publicidad',
  title: 'Meta Ads, Google Ads y TikTok Ads junto a tu ganancia real',
  description: 'Mirá qué campañas de Meta, Google, TikTok y Mercado Libre te dejan plata y cuáles te la sacan, con tu margen real y el mínimo que tenés que vender para no perder. Rentia no cambia tus anuncios.',
  tag: 'META, GOOGLE Y TIKTOK ADS',
  heading: ['Un ROAS de 3x puede', 'hacerte perder plata.'],
  lead: 'Rentia pone cada campaña al lado de tu margen real y te dice cuánto deja o cuánto se lleva. Y te dice cuánto tiene que vender, como mínimo, cada peso de publicidad para no perder.',
  worksWith: ['meta', 'google', 'tiktok', 'mercadolibre'],
  screen: <PublicidadScreen/>,
  vs: {
    title: 'Lo que cambia cuando la publicidad se mide con tu margen',
    today: ['Comparás el ROAS con un número que leíste por ahí: 3x, 4x.', 'Entrás a Meta, Google, TikTok y Mercado Libre por separado.', 'Las ventas que se anota cada plataforma no coinciden con lo que cobraste.', 'Te enterás a fin de mes de que una campaña se pasó del presupuesto.'],
    rentia: ['Un solo número para no perder plata, calculado con tu margen real.', 'Todas las campañas en una tabla, de la que más pierde a la que más deja.', 'Lo que se anota la plataforma y lo que cobró tu tienda se ven separados.', 'Ves el gasto día por día contra el presupuesto y las campañas que se pasan.'],
  },
  calc: {
    lead: 'Una campaña de Meta en noviembre, de punta a punta:',
    items: [['Ventas atribuidas', '$\u00a01.302.000', 'las informa Meta'], ['Tu margen', '× 40 %', 'antes de publicidad'], ['Te queda', '$\u00a0520.800', 'antes de publicidad'], ['Inversión', '−\u00a0$\u00a0620.000', 'la informa Meta'], ['Ganancia estimada', '−\u00a0$\u00a099.200', 'pierde plata']],
    note: <>Con un margen de 40 %, tu equilibrio es <b>2,5x</b> (1 ÷ 40 %). Esta campaña vende 2,1x: en Meta parece que funciona, pero <b>te hace perder plata</b>. Rentia la marca como rentable recién desde 2,88x, un 15 % arriba del equilibrio.</>,
  },
  features: [
    {
      title: 'Tu número para no perder plata.',
      text: 'Es cuánto tiene que vender cada peso de publicidad para pagarse solo. Sale de lo que te queda de cada venta después de productos, envíos, comisiones e impuestos, y se recalcula cuando cambian tus costos. Meta, Google y TikTok se miden con el margen de toda tu tienda; Mercado Libre, con el suyo. El mínimo de cada producto lo ves en Productos.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Para no perder plata</b><span>noviembre</span></div>
        <span className="pbBig">2,5x</span><p className="pbCardText">Cada $&nbsp;1 en publicidad tiene que traer $&nbsp;2,50 en ventas. De cada $&nbsp;100 que vendés te quedan $&nbsp;40 para pagar publicidad.</p>
        <div style={{ marginTop: 12 }}>{([['40 %', 'Toda la tienda · Meta, Google y TikTok', '2,5x'], ['25 %', 'Solo Mercado Libre · Product Ads', '4,0x']] as const).map(([margin, name, value]) => <div key={name} className="pnCostRow"><small>{margin}</small><span>{name}</span><b>{value}</b></div>)}</div>
      </div>,
    },
    {
      title: 'Cuánto podés gastar por venta.',
      text: 'Rentia hace la cuenta de un pedido promedio: cuánto vendés, cuánto te deja, cuánto se va en publicidad y cuánto te queda. Elegís cuánto querés ganar por pedido y te dice hasta cuánto podés gastar para conseguirlo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Por cada pedido</b><span>noviembre</span></div>
        {([['Venta promedio', '25.000', ''], ['Te deja antes de publicidad', '10.000', ''], ['Publicidad por pedido', '6.576', '− '], ['Ganancia por pedido', '3.424', '']] as const).map(([name, value, sign]) => <div key={name} className="pbLine"><span>{name}</span><b>{sign}$&nbsp;{value}</b></div>)}
        <p className="pbCardText" style={{ marginTop: 12 }}>Para ganar <b>$&nbsp;5.000</b> por pedido podés gastar hasta <b>$&nbsp;5.000</b> de publicidad por venta: un ROAS de 5x o más.</p>
      </div>,
    },
    {
      title: 'Cuánto gastan tus anuncios, día por día.',
      text: 'Hoy, ayer, tu promedio por día contra el presupuesto activo y cómo cerrás el mes si seguís así. Si una campaña se pasa de su presupuesto diario tres días seguidos o más, el panel te lo marca. Está para Meta Ads y para Product Ads de Mercado Libre.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Ritmo de gasto · Meta Ads</b><span>últimas dos semanas</span></div>
        <div className="pbPace"><div><small>Ayer</small><b>$&nbsp;47.000</b></div><div><small>Promedio por día</small><b>$&nbsp;40.333</b></div><div><small>Gastado en noviembre</small><b>$&nbsp;1.210.000</b></div></div>
        <div className="pbBars" role="img" aria-label="Gasto por día de las últimas dos semanas contra un presupuesto de $&nbsp;42.000 por día">{PACE.map((value, index) => <i key={index} className={value > 42 ? 'over' : ''} style={{ height: `${value / 50 * 100}%` }}/>)}<em style={{ bottom: `${42 / 50 * 100}%` }}><span>Presupuesto $&nbsp;42.000 / día</span></em></div>
        <p className="pbPaceNote"><b>Atención:</b><span>en amarillo, los días sobre el presupuesto. «Prospección · Sérum vitamina C» gastó 4 días seguidos más que su presupuesto diario.</span></p>
      </div>,
    },
    {
      title: 'Lo que dice Meta y lo que cobró tu tienda.',
      text: 'Meta se anota ventas con sus propias reglas. Rentia te las muestra al lado de todo lo que cobró tu tienda, sin mezclarlas. Y en «Por dónde llegaron» ves qué ventas entraron por cada anuncio, contadas desde tu tienda.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Noviembre</b><span>Meta Ads</span></div>
        <div className="pbCmp">
          <div><span>Ventas que se anota Meta<b>$&nbsp;3.669.000</b></span><div><i style={{ width: '47%' }}/></div></div>
          <div><span>Lo que cobró tu tienda en total<b>$&nbsp;7.850.000</b></span><div><i className="store" style={{ width: '100%' }}/></div></div>
        </div>
        <p className="pbCardText" style={{ marginTop: 12 }}>Hay ventas que Meta no se anota, y a veces se anota de más.</p>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. La publicidad está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tus cuentas publicitarias, elegir la que corresponde a tu tienda y tener cargado el costo de tus productos. Sin costos no hay margen, y sin margen Rentia no puede decirte si una campaña gana o pierde.'],
    ['¿Rentia pausa o cambia mis campañas?', 'No. Rentia lee la inversión y los resultados y te dice qué conviene mirar. Los cambios los hacés vos, en cada plataforma.'],
    ['¿La ganancia por campaña es exacta?', 'Es una estimación. Usa las ventas que se anota cada plataforma, por tu margen real, menos la inversión. Si una plataforma se anota de más, la ganancia también sale de más. Para compararla con lo que llegó a tu tienda está «Por dónde llegaron», que cuenta venta por venta de qué anuncio vino.'],
    ['¿Por qué el ROAS de Meta no coincide con el de mi tienda?', 'Porque miden cosas distintas. Meta cuenta las ventas que se anota con sus reglas; el ROAS total divide todo lo que cobró tu tienda por lo invertido. Rentia muestra las dos lecturas por separado y no las suma.'],
    ['¿Ya puedo conectar Google Ads y TikTok Ads?', 'Sí. Los conectás desde Integraciones, igual que Meta Ads y Product Ads de Mercado Libre. Cada una tiene su pestaña, y sus campañas aparecen junto a las demás en Ganancia por campaña.'],
    ['¿Y si pago publicidad en otro lado?', 'La cargás a mano: el mes, dónde y cuánto. Se resta de tu ganancia de ese mes, repartida entre sus días. Sirve para una plataforma que Rentia no conecta, otra cuenta o un mes que falta.'],
  ],
  more: ['creativos', 'utm-y-campanas', 'productos'],
  close: { title: 'Dejá de pagar campañas que te sacan plata.', text: 'Conectá tu tienda y tus cuentas publicitarias y en minutos ves qué campaña deja y cuál se lleva.' },
};

export const publicidadMini: { label: string; visual: ReactNode } = {
  label: 'Publicidad',
  visual: <><div className="pnBig">3 de 8</div><small>campañas pierden plata este mes, aunque dos venden más de 2x</small></>,
};
