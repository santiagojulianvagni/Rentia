// Pestañas de Publicidad: primero todo junto y después una por plataforma, con lo suyo adentro.
// Meta y Mercado Libre están siempre; TikTok y Google aparecen cuando la tienda los conecta.
export type AdTab={key:string;label:string;tabs?:Array<{key:string;label:string}>};

export function adTabs(input:{tiktok:boolean;google:boolean;launcher:boolean;profit?:boolean}):AdTab[] {
  return [
    // Sin permiso de Finanzas no hay ganancia por campaña.
    ...(input.profit===false?[]:[{key:'ganancia',label:'Ganancia por campaña'}]),
    {key:'meta',label:'Meta Ads',tabs:[
      {key:'meta',label:'Campañas'},
      {key:'creativos',label:'Creativos'},
      ...(input.launcher?[{key:'crear',label:'Crear anuncios'}]:[]),
      {key:'utm',label:'Revisar links'},
    ]},
    {key:'mercadolibre',label:'Mercado Libre'},
    ...(input.tiktok?[{key:'tiktok',label:'TikTok Ads'}]:[]),
    ...(input.google?[{key:'google',label:'Google Ads'}]:[]),
  ];
}

// La pestaña que se ve: la pedida si existe (un aviso o un link pueden pedir una que ya no está), con su grupo.
export function openAdTab(tabs:AdTab[],wanted:string):{group:AdTab;key:string} {
  const group=tabs.find(tab=>tab.key===wanted||tab.tabs?.some(item=>item.key===wanted));
  return group?{group,key:wanted}:{group:tabs[0],key:tabs[0].key};
}
