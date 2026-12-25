// Página "Creativos que venden" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel (pestaña Creativos de Publicidad, lib/creative-analysis).
// Es solo de Meta Ads y solo lectura: Rentia recomienda, nunca pausa ni escala anuncios.
import type { ReactNode } from 'react';
import CreativosScreen from './creativos-screen';
import type { FeaturePageData } from './types';

export const creativosPage: FeaturePageData = {
  slug: 'creativos',
  title: 'Qué anuncios de Meta te dejan ganancia y cuáles apagar',
  description: 'Rentia cruza cada anuncio de Meta Ads con tu margen real y te dice cuál escalar, cuál mantener y cuál apagar. Con hook rate, retención y la vista previa de cada creativo.',
  tag: 'CREATIVOS DE META ADS',
  heading: ['Apagá el anuncio que pierde.', 'Escalá el que te deja plata.'],
  lead: 'Rentia pone cada anuncio de Meta al lado de tu margen real y te dice cuál escalar, cuál mantener y cuál apagar, con el motivo en una línea. Así movés la plata hacia los creativos que sí la devuelven.',
  worksWith: ['meta', 'tiendanube', 'shopify'],
  screen: <CreativosScreen/>,
  vs: {
    title: 'Lo que cambia cuando cada anuncio se mide con tu margen',
    today: ['Comparás el ROAS de cada anuncio con un número de manual.', 'Apagás anuncios por intuición o porque "ya están viejos".', 'Meta suma compras de gente que solo vio el anuncio, sin hacer clic.', 'Para saber cuál era cada anuncio, lo buscás en el Administrador.'],
    rentia: ['Cada anuncio se compara con tu equilibrio, calculado con tu margen real.', 'Escalar, mantener, apagar o aprendiendo, con el motivo en una línea.', 'Elegís contar solo las compras que llegaron después de un clic.', 'Ves la miniatura y la vista previa en Instagram, Reels o Facebook.'],
  },
  calc: {
    lead: 'Un anuncio de imagen en los últimos 30 días, de punta a punta:',
    items: [['Ventas con clic', '$\u00a0248.000', 'las informa Meta'], ['Tu margen', '× 40 %', 'antes de publicidad'], ['Te queda', '$\u00a099.200', 'antes del anuncio'], ['Gasto', '−\u00a0$\u00a0214.000', 'lo informa Meta'], ['Ganancia estimada', '−\u00a0$\u00a0114.800', 'para apagar']],
    note: <>Vendió 1,2 pesos por cada peso invertido y tu equilibrio es <b>2,5x</b> (1 ÷ 40 %). Tiene buenos clics, pero no se convierten en ventas: <b>conviene apagarlo</b>. Para escalar, un anuncio tiene que vender al menos 3,25x, un 30 % arriba del equilibrio.</>,
  },
  features: [
    {
      title: 'Escalar, mantener o apagar, con el motivo.',
      text: 'Cada anuncio tiene un veredicto según su ROAS contra tu equilibrio. Si gastó poco, queda en "aprendiendo" hasta tener datos para decidir. Los más urgentes para apagar y los mejores para escalar también aparecen como avisos en Acciones, y ahí nunca te sugerimos subirle presupuesto a un anuncio cuya campaña pierde plata.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Veredicto por anuncio</b><span>equilibrio 2,5x</span></div>
        {([['Reel · Rutina de noche', 'Escalar', 'g', 'Gana bien por encima de tu equilibrio.'], ['Carrusel · Sérum vitamina C', 'Mantener', 'a', 'Está cerca del equilibrio: cubre costos con poco margen.'], ['Imagen · Promo 2x1 protector', 'Apagar', 'r', 'Atrae clics pero no se convierten en ventas.'], ['Imagen · Crema niacinamida', 'Aprendiendo', 'p', 'Todavía gastó poco para decidir.']] as const).map(([name, label, tone, reason]) => <div key={name} className="cvVerdict"><span>{name}</span><i className={`pnState ${tone}`}>{label}</i><small>{reason}</small></div>)}
      </div>,
    },
    {
      title: 'Qué videos enganchan y cuáles se saltean.',
      text: 'Hook rate: de cada 100 personas que vieron el video, cuántas se quedaron al menos 3 segundos. Retención: de esas, cuántas lo vieron casi completo. Si un video engancha poco y no vende, el motivo te lo dice.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Videos</b><span>últimos 30 días</span></div>
        {([['Reel · Rutina de noche', 39, 24], ['Reel · Textura del sérum', 35, 21], ['Video · Unboxing kit', 33, 18], ['Video · Cómo aplicar', 11, 11]] as const).map(([name, hook, hold]) => <div key={name} className="cvHook"><span>{name}</span><div><i className="h" style={{ width: `${hook * 2}%` }}/><i className="k" style={{ width: `${hold * 2}%` }}/></div><b>{hook} %<br/>{hold} %</b></div>)}
        <div className="cvLegend"><span><i style={{ background: 'var(--cyan)' }}/>Hook rate</span><span><i style={{ background: '#8fa3b8' }}/>Retención</span></div>
      </div>,
    },
    {
      title: 'Ventas confirmadas por tu tienda.',
      text: 'Si pegás en tus anuncios los parámetros de URL que te arma Rentia, cada venta pagada de Tiendanube que llega con el nombre del anuncio se cuenta como confirmada. Así comparás lo que dice Meta con lo que cobró tu tienda, anuncio por anuncio.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Reel · Rutina de noche</b><span>últimos 30 días</span></div>
        <div className="cvConfirm"><div><small>Compras con clic, según Meta</small><b>48</b></div><div><small>Confirmadas por tu tienda</small><b>41</b></div></div>
        <div className="cvUtm">utm_source={'{{site_source_name}}'}&amp;utm_medium=paid_social&amp;utm_campaign={'{{campaign.name}}'}&amp;utm_term={'{{adset.name}}'}&amp;utm_content={'{{ad.name}}'}&amp;utm_id={'{{campaign.id}}'}</div>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Creativos está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar Meta Ads con permiso de solo lectura, elegir tu cuenta publicitaria y tener cargado el costo de tus productos. Sin costos no sabemos tu margen: los anuncios se ven, pero quedan en "aprendiendo". Para las ventas confirmadas, además, pegás los parámetros de URL de Rentia en tus anuncios.'],
    ['¿Rentia pausa o escala mis anuncios?', 'No. Rentia solo lee tus anuncios y sus resultados. El veredicto es una recomendación: pausar, cambiar presupuesto o duplicar un anuncio lo hacés vos en Meta.'],
    ['¿Sirve para Google Ads y TikTok Ads?', 'No por ahora: el análisis anuncio por anuncio es solo de Meta Ads. Las campañas de Mercado Libre se ven por campaña, con su ganancia estimada, en Publicidad, y las de Google Ads y TikTok Ads también, a medida que se habilitan esas conexiones.'],
    ['¿De dónde salen las ventas de cada anuncio?', 'De lo que Meta le atribuye a cada anuncio, así que la ganancia es una estimación. Podés contar solo las compras que llegaron después de un clic. Las ventas confirmadas por tu tienda funcionan con Tiendanube y cuentan desde que pegás los parámetros de URL, no para atrás.'],
    ['¿Por qué un anuncio dice "aprendiendo"?', 'Porque todavía gastó menos de una vez y media lo que te deja una venta promedio (si Rentia no conoce tu ticket promedio, una vez y media tu costo por compra en Meta): es poco para decidir. Hay una excepción: si ya gastó más de lo que te deja una venta y no vendió nada, aparece para apagar.'],
  ],
  more: ['publicidad', 'utm-y-campanas', 'simulador-de-lanzamiento'],
  close: { title: 'Poné la plata en los anuncios que la devuelven.', text: 'Conectá tu tienda y Meta Ads y en minutos ves qué creativo escalar y cuál apagar.' },
};

export const creativosMini: { label: string; visual: ReactNode } = {
  label: 'Creativos',
  visual: <><div className="pnBig">2 de 7</div><small>anuncios para apagar: se llevan el 34 % del gasto</small></>,
};
