// Qué ve cada cuenta en el panel según lo que tiene conectado: las secciones de un canal que no
// usa no aparecen en el menú ni en el inicio. Lo ya importado no se borra: si conecta el canal,
// sus secciones vuelven solas.

export type PanelChannel='tiendanube'|'shopify'|'mercadolibre'|'meta'|'tiktok'|'google_ads';
type IntegrationRow={provider:string;status:string};

// Mercado Libre también cuenta si pide volver a autorizar: así se ve el aviso para arreglarlo.
const ACTIVE:Record<PanelChannel,string[]>={tiendanube:['connected'],shopify:['connected'],meta:['connected'],tiktok:['connected'],google_ads:['connected'],mercadolibre:['connected','authorized','reauthorization_required']};

export function connectedChannels(integrations:IntegrationRow[]) {
  const connected=new Set<PanelChannel>();
  for (const row of integrations) {
    const channel=row.provider as PanelChannel;
    if (ACTIVE[channel]?.includes(row.status)) connected.add(channel);
  }
  return connected;
}

// Una sección se ve si no depende de ningún canal o si al menos uno de los que usa está conectado.
// Mientras no se sabe qué hay conectado (cargando), se muestra todo para que el menú no salte.
export function sectionVisible(required:readonly PanelChannel[]|undefined,connected:Set<PanelChannel>|null) {
  if (!required?.length||!connected) return true;
  return required.some(channel=>connected.has(channel));
}

export const STORE_CHANNEL_LABELS={tiendanube:'Tiendanube',shopify:'Shopify',mercadolibre:'Mercado Libre'} as const;

type LayoutSection={id:string;channel?:string;metrics:string[];title:string};
const CHANNEL_SECTIONS:Record<PanelChannel,LayoutSection>={
  tiendanube:{id:'tiendanube',title:'Tiendanube',channel:'tiendanube',metrics:['tnOrders','tnRevenue','tnNetRevenue','tnProfit','tnAov']},
  shopify:{id:'shopify',title:'Shopify',channel:'shopify',metrics:['shOrders','shRevenue','shNetRevenue','shProfit','shAov']},
  meta:{id:'meta',title:'Meta Ads',channel:'meta',metrics:['metaSpend','metaRevenue','metaRoas','metaCpa']},
  google_ads:{id:'google_ads',title:'Google Ads',channel:'google_ads',metrics:['googleAdsSpend','googleAdsRevenue','googleAdsRoas','googleAdsCpa']},
  tiktok:{id:'tiktok',title:'TikTok Ads',channel:'tiktok',metrics:['tiktokSpend','tiktokRevenue','tiktokRoas','tiktokCpa']},
  mercadolibre:{id:'mercadolibre',title:'Mercado Libre',channel:'mercadolibre',metrics:['mlOrders','mlRevenue','mlNetRevenue','mlProfit','mlAov']},
};
// Orden en que se suman al final los bloques de los canales recién conectados.
const APPENDED_CHANNELS:PanelChannel[]=['tiendanube','shopify','mercadolibre','meta','google_ads','tiktok'];

// ROAS y CPA que informa una plataforma de anuncios. Sin inversión o sin compras quedan en 0
// (nunca NaN ni Infinity), igual que los de Meta.
export function reportedAdMetrics(spend:number,revenue:number,conversions:number) {
  const cost=Number(spend)||0,value=Number(revenue)||0,count=Number(conversions)||0;
  return {roas:cost>0?value/cost:0,cpa:count>0?cost/count:0};
}

// Bloques del inicio: se ocultan los de canales sin conectar (salvo que tengan ventas en el
// período, por ejemplo de una tienda que se desconectó) y se suman los de canales conectados
// que la vista guardada todavía no tiene (por ejemplo, Shopify recién conectada).
export function dashboardSections<T extends LayoutSection>(sections:T[],connected:Set<PanelChannel>|null,hasData:(channel:string)=>boolean=()=>false):T[] {
  if (!connected) return sections;
  const visible=sections.filter(section=>{
    const channel=section.channel||'custom';
    if (!(channel in CHANNEL_SECTIONS)) return true;
    return connected.has(channel as PanelChannel)||hasData(channel);
  });
  const used=new Set(sections.flatMap(section=>section.metrics));
  const present=new Set(sections.map(section=>section.channel));
  for (const channel of APPENDED_CHANNELS) {
    const block=CHANNEL_SECTIONS[channel];
    if (!connected.has(channel)||present.has(channel)||block.metrics.some(metric=>used.has(metric))) continue;
    visible.push({...block,metrics:[...block.metrics]} as unknown as T);
  }
  return visible;
}

// Orden de las tarjetas de Integraciones: primero lo conectado, después lo que se puede conectar y al final
// lo que viene. En cada grupo, primero las tiendas, después Mercado Libre con Mercado Pago y los anuncios.
const INTEGRATION_ORDER=['tiendanube','shopify','mercadolibre','mercadopago','meta','tiktok','google'];
export function sortIntegrations<T extends {key:string;state:'connected'|'available'|'soon'}>(cards:T[]):T[] {
  const rank={connected:0,available:1,soon:2};
  return [...cards].sort((a,b)=>rank[a.state]-rank[b.state]||INTEGRATION_ORDER.indexOf(a.key)-INTEGRATION_ORDER.indexOf(b.key));
}
