// Página "Creativos que venden" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel (Publicidad → Meta Ads → Creativos: components/panel/
// meta-creatives.tsx, video-retention.tsx y creative-videos.tsx). Es solo de Meta Ads.
import type { ReactNode } from 'react';
import CreativosScreen from './creativos-screen';
import type { FeaturePageData } from './types';

export const creativosPage: FeaturePageData = {
  slug: 'creativos',
  title: 'Qué anuncios de Meta te dejan ganancia y cuáles apagar',
  description: 'Rentia cruza cada anuncio de Meta Ads con tu margen real y te dice cuál escalar, cuál mantener y cuál apagar. Y te muestra en qué segundo de cada video se va la gente.',
  tag: 'CREATIVOS DE META ADS',
  heading: ['Apagá el anuncio que pierde.', 'Escalá el que te deja plata.'],
  lead: 'Rentia pone cada anuncio de Meta al lado de tu margen real y te dice cuál escalar, cuál mantener y cuál apagar, con el motivo en una línea. En los videos, además, ves en qué segundo se va la gente.',
  worksWith: ['meta', 'tiendanube', 'shopify'],
  screen: <CreativosScreen/>,
  vs: {
    title: 'Lo que cambia cuando cada anuncio se mide con tu margen',
    today: ['Comparás el ROAS de cada anuncio con un número de manual.', 'Apagás anuncios por intuición o porque "ya están viejos".', 'Meta suma compras de gente que solo vio el anuncio, sin hacer clic.', 'Sabés que un video no anda, pero no en qué momento lo dejan.'],
    rentia: ['Cada anuncio se compara con tu equilibrio, calculado con tu margen real.', 'Escalar, mantener, apagar o aprendiendo, con el motivo en una línea.', 'Elegís contar solo las compras que llegaron después de un clic.', 'Ves segundo a segundo dónde se va la gente, contra tus otros videos.'],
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
      title: 'En qué segundo se va la gente.',
      text: 'Cada video trae su curva: de cada 100 que lo empezaron, cuántos seguían mirando en cada momento, al lado del promedio de tus otros videos. Si hay una caída fuera de lo común, Rentia te la marca. Te dice dónde se van, no por qué: eso lo ves vos en esa parte del video.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Video · Unboxing kit hidratación</b><span>retención</span></div>
        <div className="cvCurve" role="img" aria-label="De cada 100 que empezaron el video, 45 seguían a los 7 segundos y 30 a los 8">{[100, 84, 70, 61, 56, 52, 48, 45, 30, 28, 27, 26, 25, 24, 23].map((value, second) => <i key={second} className={second === 8 ? 'drop' : ''} style={{ height: `${value}%` }}/>)}</div>
        <div className="cvAxis"><span>0 s</span><span>7 s</span><span>14 s</span></div>
        <div className="cvVerdict"><span>Siguen a los 3 segundos</span><b>61 %</b></div>
        <p className="cvText"><b>Hay una caída fuerte entre los segundos 7 y 9.</b> Se va el 38 % de los que seguían mirando.</p>
      </div>,
    },
    {
      title: 'Varios videos en un anuncio: cuál vende.',
      text: 'Meta reparte la plata entre los videos de un mismo anuncio, y no siempre le da más al que más vende. Rentia te muestra cuánto gastó, cuánto vendió y cuánto te dejó cada uno.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Anuncio con 2 videos</b><span>14 ventas</span></div>
        {([['Testeo de texturas', '129.600', '72 %', '5 compras', '−\u00a0$\u00a077.600', 'r'], ['Antes y después', '50.400', '28 %', '9 compras', '$\u00a043.200', 'g']] as const).map(([name, spend, share, sales, profit, tone]) => <div key={name} className="cvVerdict"><span>{name}</span><i className={`pnState ${tone}`}>{profit}</i><small>Gastó $&nbsp;{spend} ({share}) · {sales}{tone === 'g' ? ' · El que más vendió' : ''}</small></div>)}
        <p className="cvText">«Testeo de texturas» se llevó el 72 % del gasto, pero el que más vendió es «Antes y después»: <b>9 de las 14 ventas</b>.</p>
      </div>,
    },
    {
      title: 'Ventas confirmadas por tu tienda.',
      text: 'Rentia te arma una marca para pegar en tus anuncios. Con la marca puesta, cada venta de Tiendanube que entra por un anuncio aparece confirmada en ese anuncio. Así comparás lo que dice Meta con lo que cobró tu tienda.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Reel · Rutina de noche</b><span>últimos 30 días</span></div>
        <div className="cvConfirm"><div><small>Compras con clic, según Meta</small><b>48</b></div><div><small>Confirmadas por tu tienda</small><b>41</b></div></div>
        <p className="cvText">Las otras 7 las cuenta Meta, pero no llegaron a tu tienda con la marca de este anuncio.</p>
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Creativos está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar Meta Ads, elegir tu cuenta publicitaria y tener cargado el costo de tus productos. Sin costos no sabemos tu margen: los anuncios se ven, pero quedan en "aprendiendo". Para las ventas confirmadas, además, les ponés a tus anuncios la marca que te da Rentia.'],
    ['¿Rentia pausa o escala mis anuncios?', 'No. El veredicto es una recomendación: los cambios en tus anuncios los hacés vos en Meta.'],
    ['¿Sirve para Google Ads y TikTok Ads?', 'El análisis anuncio por anuncio es solo de Meta Ads. Google Ads, TikTok Ads y la publicidad de Mercado Libre también se conectan, y las ves por campaña, con su ganancia estimada, en Publicidad.'],
    ['¿De dónde salen las ventas de cada anuncio?', 'De lo que Meta le atribuye a cada anuncio, así que la ganancia es una estimación. Podés contar solo las compras que llegaron después de un clic. Las ventas confirmadas por tu tienda funcionan con Tiendanube y cuentan desde que ponés la marca, no para atrás.'],
    ['¿Por qué un anuncio dice "aprendiendo"?', 'Porque todavía gastó menos de una vez y media lo que te deja una venta promedio (si Rentia no conoce tu ticket promedio, una vez y media tu costo por compra en Meta): es poco para decidir. Hay una excepción: si ya gastó más de lo que te deja una venta y no vendió nada, aparece para apagar.'],
    ['¿Por qué un video no muestra la curva?', 'Porque tiene pocas reproducciones: hacen falta al menos 300. Con menos, la curva cambia mucho de un día para el otro. Si un anuncio junta varios videos, Meta manda una sola curva de todos juntos.'],
  ],
  more: ['publicidad', 'utm-y-campanas', 'simulador-de-lanzamiento'],
  close: { title: 'Poné la plata en los anuncios que la devuelven.', text: 'Conectá tu tienda y Meta Ads y en minutos ves qué creativo escalar y cuál apagar.' },
};

export const creativosMini: { label: string; visual: ReactNode } = {
  label: 'Creativos',
  visual: <><div className="pnBig">2 de 7</div><small>anuncios para apagar: se llevan el 34 % del gasto</small></>,
};
