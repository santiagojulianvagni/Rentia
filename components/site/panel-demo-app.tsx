'use client';

// Demo del panel para la página principal: las secciones son los componentes reales del panel
// (Dashboard, Productos, Publicidad y Estado de resultados) con datos de ejemplo de lib/panel-demo-data.
// El marco (menú lateral y barra de arriba) copia el marcado de app/panel/page.tsx, que depende de la
// sesión. Nada consulta al servidor, guarda datos ni sale de la página.
import '../../app/report-details.css';
import '../../app/order-review.css';
import '../../app/panel/panel-v2.css';
import '../../app/panel/rp.css';
import '../../app/panel/rp-extra.css';
import '../../app/panel/rp-glass.css';
import '../../app/panel/area-celular.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CalendarDays, ChevronDown, Coins, FileSpreadsheet, Languages, LayoutDashboard, Megaphone, Menu, PackageSearch, PanelLeft, Plus, Search, X } from 'lucide-react';
import { DashboardOverview } from '../../app/panel/sections/dashboard';
import { productAds } from '../../lib/product-profit';
import { ProductAnalyticsSection } from '../../app/panel/sections/products';
import { AdvertisingSection } from '../../app/panel/sections/advertising';
import { AccessContext, PreferencesContext, RpRing, configurationSections, defaultDashboardLayout, operationSections, overviewSections, useMoney, type DashboardLayoutConfig, type NavItem, type Preferences } from '../../app/panel/shared';
import CampaignProfit from '../panel/campaign-profit';
import IncomeStatement, { type MonthData } from '../panel/income-statement';
import { PanelDemoContext } from '../panel/demo-mode';
import type { PanelChannel } from '../../lib/panel-channels';
import { brandBreakEven, campaignMargins, campaignProfits, productBreakEvens } from '../../lib/campaign-profit';
import { campaignAverages, campaignDailyBudget, campaignIsActive, dailySeries, overBudgetStreak, spendPacing } from '../../lib/ad-pacing';
import { formatDisplayRange } from '../../lib/display-dates';
import { buildAlerts, defaultAlertSettings, urgentAlerts } from '../../lib/alerts';
import { loadDictionary, translateDocument } from '../../lib/ui-translate';
import { buildPanelDemo, demoIncomeDetail, demoIncomeMonth, lastClosedMonth, DEMO_STORE_NAME } from '../../lib/panel-demo-data';
import { LANG_LOCALE, type Lang } from '../../lib/landing-i18n';

type DemoSection='resumen'|'productos'|'publicidad'|'resultados';
const DEMO_SECTIONS:Array<{id:DemoSection;label:string;icon:typeof LayoutDashboard}>=[
  {id:'resumen',label:'Dashboard',icon:LayoutDashboard},
  {id:'productos',label:'Productos',icon:PackageSearch},
  {id:'publicidad',label:'Publicidad',icon:Megaphone},
  {id:'resultados',label:'Estado de resultados',icon:FileSpreadsheet},
];
// Secciones del panel que en la demo llevan a la más parecida.
const CLOSEST:Record<string,DemoSection>={resumen:'resumen',productos:'productos',costos:'productos',inventario:'productos',publicidad:'publicidad',resultados:'resultados'};
const CONNECTED=new Set<PanelChannel>(['tiendanube','mercadolibre','shopify','meta','google_ads','tiktok']);
const ONLY_DEMO='En esta demo podés recorrer Dashboard, Productos, Publicidad y Estado de resultados.';
const NOTHING_LEAVES='Es una demo: acá no se descarga, comparte ni actualiza nada.';
// Botones que descargan, comparten o actualizan datos: en la demo no hacen nada.
const BLOCKED_ICONS='.lucide-download,.lucide-share-2,.lucide-share,.lucide-printer,.lucide-refresh-cw';
const BLOCKED_TEXT=/exportar|export|descargar|download|baixar|compartir|share|compartilhar|actualizar|update|atualizar|reautorizar/i;
const noop=()=>undefined;
const preferences:Preferences={currency:'ARS',language:'es',rates:{ARS:1},rateSource:'Cotización en pesos argentinos',setCurrency:noop,setLanguage:noop,refreshRates:async()=>undefined};
const loadDemoMonth=async(month:string,until:string):Promise<MonthData|null>=>demoIncomeMonth(month,new Date(),until);
const loadDemoDetail=async(month:string)=>demoIncomeDetail(month);

export default function PanelDemoApp({lang}:{lang:Lang}) {
  return <PanelDemoContext.Provider value={true}><PreferencesContext.Provider value={preferences}><AccessContext.Provider value={true}><DemoPanel lang={lang}/></AccessContext.Provider></PreferencesContext.Provider></PanelDemoContext.Provider>;
}

function DemoPanel({lang}:{lang:Lang}) {
  const money=useMoney();
  const demo=useMemo(()=>buildPanelDemo(new Date()),[]);
  const demoAds=useMemo(()=>productAds(demo.dashboard),[demo]),demoPrevious=useMemo(()=>({totals:demo.previousDashboard.metrics,period:demo.previousDashboard.period,ads:productAds(demo.previousDashboard)}),[demo]);
  // Ritmo de gasto de Meta, con las mismas cuentas que hace el servidor (app/api/ads).
  const metaAds=useMemo(()=>{
    const rows=demo.metaSpendRows,today=demo.today;
    const active=demo.metaAds.campaigns.filter(campaignIsActive);
    const streaks:Record<string,number>={};
    for(const row of active){const streak=overBudgetStreak(rows,row.external_campaign_id,campaignDailyBudget(row),today);if(streak)streaks[row.external_campaign_id]=streak;}
    const pace=spendPacing({rows,today,activeBudget:active.reduce((sum,row)=>sum+campaignDailyBudget(row),0),activeIds:active.map(row=>row.external_campaign_id)});
    return {...demo.metaAds,pacing:{...pace,todayDate:today,activeCampaigns:active.length,streaks,series:dailySeries(rows,today),averages:campaignAverages(rows,today,pace.days)}};
  },[demo]);
  const [active,setActive]=useState<DemoSection>('resumen');
  const [advertisingTab,setAdvertisingTab]=useState<'ganancia'|'meta'>('ganancia');
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [navOpen,setNavOpen]=useState(false);
  const [layout,setLayout]=useState<DashboardLayoutConfig>(defaultDashboardLayout);
  const [toast,setToast]=useState('');
  const root=useRef<HTMLDivElement>(null);
  const main=useRef<HTMLDivElement>(null);
  const toastTimer=useRef<number|undefined>(undefined);
  const initialMonth=useMemo(()=>lastClosedMonth(new Date()),[]);
  const periodLabel=formatDisplayRange(demo.range,LANG_LOCALE[lang]);
  const store=DEMO_STORE_NAME;
  const storeInitials=store.split(/\s+/).map(word=>word[0]).join('').slice(0,2).toUpperCase();

  // En /en y /pt el panel se traduce con el mismo traductor del panel, solo dentro del marco.
  useEffect(()=>{
    if(lang==='es')return;
    let stop:(()=>void)|undefined;let cancelled=false;
    loadDictionary(lang).then(dictionary=>{if(!cancelled&&root.current)stop=translateDocument(dictionary,root.current);}).catch(()=>undefined);
    return ()=>{cancelled=true;stop?.();};
  },[lang]);
  useEffect(()=>()=>window.clearTimeout(toastTimer.current),[]);

  const showToast=(text:string)=>{setToast(text);window.clearTimeout(toastTimer.current);toastTimer.current=window.setTimeout(()=>setToast(''),3200);};
  // Cambia de sección dentro del marco: el contenido vuelve arriba sin mover la página.
  const open=(section:string)=>{
    const target=CLOSEST[section.split(':')[0]];
    if(!target){showToast(ONLY_DEMO);return;}
    setNavOpen(false);
    if(target!==active){setActive(target);if(main.current)main.current.scrollTop=0;}
  };
  const metaMargins=campaignMargins(demo.dashboard);
  const metrics=demo.dashboard.metrics;
  const brand=brandBreakEven(metaMargins.overall,metrics.revenue,metrics.totalAdSpend||0);
  const productRoas=productBreakEvens(demo.products);
  const campaignRows=campaignProfits({meta:metaAds.campaigns,mercadolibre:demo.meliCampaigns,tiktok:demo.dashboard.tiktokAds?.campaigns||[],google:demo.dashboard.googleAds?.campaigns||[],metaMargin:metaMargins.meta,meliMargin:metaMargins.mercadolibre});
  // Las mismas "cosas para mirar" que arma el panel, con los datos de ejemplo.
  const alertMetrics=(value:typeof metrics)=>({revenue:value.totalRevenue,profit:value.profit,margin:value.margin,orders:value.totalOrders});
  const watched=urgentAlerts(buildAlerts({metrics:alertMetrics(metrics),previous:alertMetrics(demo.previousDashboard.metrics),quality:demo.dashboard.quality,adsConnected:true,products:demo.products,missingCosts:0,campaigns:campaignRows,settings:defaultAlertSettings,money})).map(alert=>({alert,state:'new' as const}));
  const navGroups:Array<[string,NavItem[],boolean]>=[['RESUMEN',overviewSections,false],['OPERACIÓN',operationSections,false],['CONFIGURACIÓN',configurationSections,true]];
  const activeLabel=DEMO_SECTIONS.find(item=>item.id===active)?.label||'Dashboard';
  const quality=demo.dashboard.quality;

  // Nada sale del marco: los enlaces no navegan y las descargas, compartir y actualizar no hacen nada.
  const guard=(event:React.MouseEvent)=>{
    const target=event.target instanceof Element?event.target:null;if(!target)return;
    if(target.closest('a[href]')){event.preventDefault();return;}
    const button=target.closest('button');
    if(button&&(button.querySelector(BLOCKED_ICONS)||BLOCKED_TEXT.test(button.textContent||''))){event.preventDefault();event.stopPropagation();showToast(NOTHING_LEAVES);}
  };

  return <div ref={root} className="p-root p-glass" onClickCapture={guard} onSubmitCapture={event=>event.preventDefault()}>
    <div className={`p-app ${navOpen?"p-navOpen":""}`}>
      <aside className="p-side">
        <div className="p-sideTop"><a className="p-brand" href="/panel?section=resumen" title="Rentia" onClick={event=>{event.preventDefault();open('resumen');}}><img src="/favicon.svg" alt=""/><span className="p-brandName"><span>Rentia</span><small>{store} · Pro</small></span></a><button type="button" className="p-iconBtn p-hideSm" aria-label="Contraer menú" title="Contraer menú" onClick={()=>showToast(ONLY_DEMO)}><PanelLeft className="p-i" aria-hidden="true"/></button><button type="button" className="p-iconBtn p-mobileClose" onClick={()=>setNavOpen(false)} aria-label="Cerrar navegación"><X className="p-i" aria-hidden="true"/></button></div>
        <nav className="p-navScroll" aria-label="Navegación principal">{navGroups.map(([group,items,collapsible])=><div key={group}>{collapsible?<button type="button" className="p-navGroup p-navToggle" aria-expanded={settingsOpen} onClick={()=>setSettingsOpen(current=>!current)}>{group}<ChevronDown aria-hidden="true"/></button>:<div className="p-navGroup">{group}</div>}<div className={`p-navList ${collapsible&&!settingsOpen?'p-closed':''}`}>{items.map(item=>{const Icon=item.icon;const on=active===item.id;return <button type="button" key={item.id} className={`p-navItem ${on?'p-on':''}`} onClick={()=>open(item.id)} title={item.label} aria-current={on?'page':undefined}><Icon className="p-i" aria-hidden="true" strokeWidth={1.9}/><span className="p-navLabel">{item.label}</span></button>;})}</div></div>)}</nav>
        <div className="p-sideFoot">
          <button type="button" className="p-status tone-healthy" onClick={()=>showToast(ONLY_DEMO)} title="Datos al día"><span className="p-pulse"/><span className="p-txt">Datos al día</span></button>
          <button type="button" className="p-sideQuality p-ready" onClick={()=>showToast(ONLY_DEMO)} title={`${quality.score}% de calidad de datos`}><RpRing value={quality.score} size={34} color="#32d583"/><span className="p-txt"><b>{quality.score}% calidad de datos</b><small>{`${quality.totalOrders.toLocaleString(LANG_LOCALE[lang])} órdenes con costos completos`}</small></span></button>
        </div>
      </aside>
      <button type="button" className="p-navScrim" onClick={()=>setNavOpen(false)} aria-label="Cerrar navegación"/>
      <div className="p-main" ref={main}>
        <header className="p-top">
          <button type="button" className="p-iconBtn p-mobileMenu" onClick={()=>setNavOpen(true)} aria-label="Abrir navegación"><Menu className="p-i" aria-hidden="true"/></button>
          <div className="p-crumbs"><small title={store}>{store}</small><small aria-hidden="true">›</small><b>{activeLabel}</b></div>
          <div className="p-topRight">
            <button type="button" className="p-ctrlBtn p-hideMd p-paletteBtn" onClick={()=>showToast(ONLY_DEMO)}><Search className="p-i" aria-hidden="true"/><span className="p-paletteText">Buscar órdenes, productos o clientes…</span> <span className="p-kbd">Ctrl K</span></button>
            <button type="button" className="p-liveChip p-hideSm tone-healthy" title="Datos al día" aria-label="Datos al día"><span className="p-pulse"/><span className="p-liveText">Datos al día</span></button>
            <div className="p-ctrl"><button type="button" className="p-ctrlBtn" aria-label={`Período: ${periodLabel}`} title={periodLabel}><CalendarDays className="p-i" aria-hidden="true"/><span>Últimos 30 días</span><ChevronDown className="p-i" aria-hidden="true"/></button></div>
            <div className="p-ctrl p-hideSm"><button type="button" className="p-ctrlBtn" aria-label="Moneda de visualización"><Coins className="p-i" aria-hidden="true"/><span>ARS</span><ChevronDown className="p-i" aria-hidden="true"/></button></div>
            <div className="p-ctrl p-hideSm"><button type="button" className="p-ctrlBtn" aria-label="Idioma"><Languages className="p-i" aria-hidden="true"/><span className="p-ctrlLabel">{lang.toUpperCase()}</span></button></div>
            <button type="button" className="p-btn p-primary p-small p-costBtn" onClick={()=>open('costos')}><Plus className="p-i" aria-hidden="true"/><span className="p-hideSm">Cargar costo</span></button>
            <div className="p-ctrl"><button type="button" className="p-ctrlBtn p-bellBtn" aria-label="Alertas"><Bell className="p-i" aria-hidden="true"/></button></div>
            <div className="p-ctrl"><button type="button" className="p-avatar" aria-label="Mi cuenta">{storeInitials}</button></div>
          </div>
        </header>
        <main className="p-content appPage">
          <fieldset className="managementFields">
            {active==='resumen'?<DashboardOverview periodName="Últimos 30 días" watch={{items:watched,ready:true,onMark:noop}} connected={CONNECTED} dashboard={demo.dashboard} previousDashboard={demo.previousDashboard} syncing={false} days={30} storeName={store} periodLabel={periodLabel} layout={layout} savingLayout={false} onNavigate={open} onEdit={()=>showToast(ONLY_DEMO)} onLayoutReorder={setLayout} onChartChange={noop} onPeriodChange={()=>showToast('En la demo se ven los últimos 30 días.')}/>
            :active==='productos'?<ProductAnalyticsSection rows={demo.products} period={periodLabel} syncing={false} onSync={noop} ads={demoAds} previous={demoPrevious} previousRows={demo.previousProducts}/>
            :active==='publicidad'?<><div style={{marginBottom:18}}><div className="p-tabs" role="tablist" aria-label="Plataforma publicitaria" style={{display:'inline-flex'}}><button type="button" role="tab" aria-selected={advertisingTab==='ganancia'} className={advertisingTab==='ganancia'?'p-on':''} onClick={()=>setAdvertisingTab('ganancia')}>Ganancia por campaña</button><button type="button" role="tab" aria-selected={advertisingTab==='meta'} className={advertisingTab==='meta'?'p-on':''} onClick={()=>setAdvertisingTab('meta')}>Meta Ads</button></div></div>
              {advertisingTab==='ganancia'?<CampaignProfit rows={campaignRows} money={money} metaMargin={metaMargins.meta} meliMargin={metaMargins.mercadolibre} metaComparable meliComparable metaConnected meliConnected tiktokConnected tiktokComparable googleConnected googleComparable period={periodLabel} onNavigate={open} brand={brand} products={productRoas}/>
              :<AdvertisingSection connected data={metaAds} dashboard={demo.dashboard} margin={metaMargins.meta} period={periodLabel} syncing={false} message="" onSync={noop} onConnect={noop} onAccountChange={noop}/>}</>
            :<IncomeStatement money={value=>money(value)} storeName={store} loadMonth={loadDemoMonth} loadDetail={loadDemoDetail} initialMonth={initialMonth}/>}
          </fieldset>
        </main>
      </div>
    </div>
    <div className="p-toasts" aria-live="polite">{toast&&<div className="p-toast" role="status">{toast}</div>}</div>
  </div>;
}
