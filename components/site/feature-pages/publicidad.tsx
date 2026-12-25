// Página "Meta, Google y TikTok Ads" con la plantilla nueva. Los números son ilustrativos; lo que dice
// de Rentia está revisado contra el panel (Ganancia por campaña, ROAS de equilibrio, ritmo de gasto y
// la pestaña de Meta Ads). Rentia solo lee las cuentas publicitarias: nunca pausa ni cambia campañas.
import type { ReactNode } from 'react';
import PublicidadScreen from './publicidad-screen';
import type { FeaturePageData } from './types';

const PACE = [36, 39, 41, 38, 35, 40, 44, 47, 46, 48, 45, 39, 41, 47];

export const publicidadPage: FeaturePageData = {
  slug: 'publicidad',
  title: 'Meta Ads, Google Ads y TikTok Ads junto a tu ganancia real',
  description: 'Mirá qué campañas de Meta, Google, TikTok y Mercado Libre te dejan plata y cuáles te la sacan, con tu margen real y tu ROAS de equilibrio. Rentia solo lee tus cuentas: nunca cambia tus anuncios.',
  tag: 'META, GOOGLE Y TIKTOK ADS',
  heading: ['Un ROAS de 3x puede', 'hacerte perder plata.'],
  lead: 'Rentia pone cada campaña al lado de tu margen real y te dice cuánto deja o cuánto se lleva. Con tu ROAS de equilibrio sabés el mínimo que tiene que vender cada peso de publicidad para no perder.',
  worksWith: ['meta', 'google', 'tiktok', 'mercadolibre'],
  screen: <PublicidadScreen/>,
  vs: {
    title: 'Lo que cambia cuando la publicidad se mide con tu margen',
    today: ['Comparás el ROAS con un número que leíste por ahí: 3x, 4x.', 'Entrás a Meta, Google, TikTok y Mercado Libre por separado.', 'Las ventas que se atribuye cada plataforma no coinciden con lo que cobraste.', 'Te enterás a fin de mes de que una campaña se pasó del presupuesto.'],
    rentia: ['Cada campaña tiene su equilibrio, calculado con tu margen real.', 'Todas las campañas en una tabla, de la que más pierde a la que más deja.', 'Lo que atribuye la plataforma y lo que cobró tu tienda se ven separados.', 'Ves el gasto día por día contra el presupuesto y las campañas que se pasan.'],
  },
  calc: {
    lead: 'Una campaña de Meta en noviembre, de punta a punta:',
    items: [['Ventas atribuidas', '$\u00a01.302.000', 'las informa Meta'], ['Tu margen', '× 40 %', 'antes de publicidad'], ['Te queda', '$\u00a0520.800', 'antes de publicidad'], ['Inversión', '−\u00a0$\u00a0620.000', 'la informa Meta'], ['Ganancia estimada', '−\u00a0$\u00a099.200', 'pierde plata']],
    note: <>Con un margen de 40 %, tu equilibrio es <b>2,5x</b> (1 ÷ 40 %). Esta campaña vende 2,1x: en Meta parece que funciona, pero <b>te hace perder plata</b>. Rentia la marca como rentable recién desde 2,88x, un 15 % arriba del equilibrio.</>,
  },
  features: [
    {
      title: 'Tu ROAS de equilibrio, con tu margen real.',
      text: 'Sale de lo que te queda de cada venta después de productos, envíos, comisiones e impuestos, y se recalcula solo cuando cambian tus costos. Las campañas que llevan a tu tienda online usan el margen de la tienda; las de Mercado Libre, el de Mercado Libre.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>ROAS de equilibrio</b><span>noviembre</span></div>
        <span className="pbBig">2,73x</span><p className="pbCardText">Cada $&nbsp;1 en publicidad tiene que traer $&nbsp;2,73 en ventas para no perder plata.</p>
        <div style={{ marginTop: 12 }}>{([['40 %', 'Tienda online · Meta, Google y TikTok', '2,5x'], ['25 %', 'Mercado Libre · Product Ads', '4,0x']] as const).map(([margin, name, value]) => <div key={name} className="pnCostRow"><small>{margin}</small><span>{name}</span><b>{value}</b></div>)}</div>
      </div>,
    },
    {
      title: 'Cuánto gastan tus anuncios, día por día.',
      text: 'Hoy, ayer, tu promedio por día contra el presupuesto activo y cómo cerrás el mes a este ritmo. Si una campaña se pasa de su presupuesto diario tres días seguidos o más, el panel te lo marca. Está para Meta Ads y para Product Ads de Mercado Libre.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Ritmo de gasto · Meta Ads</b><span>últimos 14 días</span></div>
        <div className="pbPace"><div><small>Ayer</small><b>$&nbsp;47.000</b></div><div><small>Promedio por día</small><b>$&nbsp;41.900</b></div><div><small>Uso del presupuesto, 7 días</small><b>106 %</b></div></div>
        <div className="pbBars" role="img" aria-label="Gasto por día de los últimos 14 días contra un presupuesto de $&nbsp;42.000 por día">{PACE.map((value, index) => <i key={index} className={value > 42 ? 'over' : ''} style={{ height: `${value / 50 * 100}%` }}/>)}<em style={{ bottom: `${42 / 50 * 100}%` }}><span>Presupuesto $&nbsp;42.000 / día</span></em></div>
        <p className="pbPaceNote"><b>Atención:</b><span>en amarillo, los días sobre el presupuesto. «Prospección · Sérum vitamina C» gastó 4 días seguidos más que su presupuesto diario.</span></p>
      </div>,
    },
    {
      title: 'Lo que dice Meta y lo que cobró tu tienda, por separado.',
      text: 'Meta se atribuye ventas con sus propias reglas. Rentia te muestra esa lectura al lado de la facturación completa de tu tienda, sin sumarlas. Para ver si tu negocio gana, mirá el total; para comparar campañas entre sí, lo atribuido.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Noviembre</b><span>Meta Ads</span></div>
        <div className="pbCmp">
          <div><span>Ventas que se atribuye Meta<b>$&nbsp;3.669.000</b></span><div><i style={{ width: '47%' }}/></div></div>
          <div><span>Lo que cobró tu tienda en total<b>$&nbsp;7.850.000</b></span><div><i className="store" style={{ width: '100%' }}/></div></div>
        </div>
        <p className="pbCardText" style={{ marginTop: 12 }}>Hay ventas que Meta no se adjudica, y a veces se adjudica de más. Rentia nunca mezcla las dos cifras.</p>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. La publicidad está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tus cuentas publicitarias con permiso de solo lectura, elegir la cuenta que corresponde a tu tienda y tener cargado el costo de tus productos. Sin costos no hay margen, y sin margen Rentia no puede decirte si una campaña gana o pierde.'],
    ['¿Rentia pausa o cambia mis campañas?', 'No. Rentia solo lee la inversión y los resultados: nunca crea, pausa, cambia ni borra anuncios o presupuestos. Las decisiones las tomás vos, en cada plataforma.'],
    ['¿La ganancia por campaña es exacta?', 'Es una estimación: las órdenes de tu tienda no traen la campaña que las generó. Por eso usamos las ventas que la plataforma le atribuye a cada campaña, por tu margen real del canal, menos la inversión. Si una plataforma se atribuye de más, la ganancia estimada también sale de más.'],
    ['¿Por qué el ROAS de Meta no coincide con el de mi tienda?', 'Porque miden cosas distintas. Meta cuenta las ventas que se atribuye con sus reglas; el ROAS total divide todo lo que cobró tu tienda por lo invertido. Rentia muestra las dos lecturas por separado y no las suma.'],
    ['¿Ya puedo conectar Google Ads y TikTok Ads?', 'Meta Ads y Product Ads de Mercado Libre ya se conectan. Google Ads y TikTok Ads se están habilitando: si en tu panel figuran como «Próximamente», todavía no están disponibles para tu cuenta. Cuando estén, sus campañas aparecen en la misma tabla, con el margen de tu tienda online.'],
  ],
  more: ['creativos', 'utm-y-campanas', 'productos'],
  close: { title: 'Dejá de pagar campañas que te sacan plata.', text: 'Conectá tu tienda y tus cuentas publicitarias y en minutos ves qué campaña deja y cuál se lleva.' },
};

export const publicidadMini: { label: string; visual: ReactNode } = {
  label: 'Publicidad',
  visual: <><div className="pnBig">3 de 8</div><small>campañas pierden plata este mes, aunque dos venden más de 2x</small></>,
};
