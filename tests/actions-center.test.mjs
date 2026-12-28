import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {alertKeys,alertState,cameBack,isHidden,marksToLower,timedMark,withMarks,withoutMarks,ALERT_MARK}=await import('../lib/alert-marks.ts');
const {buildAlerts,byImportance,defaultAlertSettings}=await import('../lib/alerts.ts');
const {creativeActions}=await import('../lib/creative-actions.ts');
const {opportunities}=await import('../lib/opportunities.ts');
const {marginCause,marginDropCause}=await import('../lib/alerts.ts');
const {amountFromText}=await import('../lib/plain-labels.ts');

// La página Acciones: causa del margen, plata en juego, oportunidades y «ya lo hice / recordámelo».
const money=value=>`$ ${Math.round(value).toLocaleString('es-AR')}`;
const parts=(extra={})=>({ads:500000,productCost:200000,shipping:100000,commissions:80000,taxes:0,additional:0,fixed:60000,...extra});
const input=(extra={})=>({metrics:{revenue:1000000,profit:60000,margin:6,orders:30,parts:parts()},previous:null,quality:{completeOrders:30,totalOrders:30},adsConnected:true,metaProblem:null,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money,...extra});
const find=(value,id)=>buildAlerts(value).find(alert=>alert.id===id);

test('a low margin says what takes the money and how much to cut',()=>{
  const alert=find(input(),'margin-low');
  assert.match(alert.detail,/la publicidad: se lleva \$ 50 de cada \$ 100/);
  assert.match(alert.detail,/gastar \$ 40\.000 menos y vender lo mismo/);
  assert.equal(Math.round(alert.amount.value),40000);
  assert.equal(alert.section,'publicidad:ganancia');
  const product=find(input({metrics:{revenue:1000000,profit:60000,margin:6,orders:30,parts:parts({ads:0,productCost:700000})}}),'margin-low');
  assert.match(product.detail,/el costo de los productos: se lleva \$ 70 .* te faltan \$ 40\.000 de ganancia/);
  // Si gastar menos en publicidad no alcanza para llegar, no se promete.
  assert.doesNotMatch(find(input({metrics:{revenue:1000000,profit:-600000,margin:-60,orders:30,parts:parts()}}),'margin-low').detail,/gastar/);
  // Sin el detalle de costos (demo, resumen semanal) queda la explicación de siempre.
  assert.match(find(input({metrics:{revenue:1000,profit:60,margin:6,orders:30}}),'margin-low').detail,/mismo margen real del tablero/);
});

test('a margin drop names what grew the most, only if something did',()=>{
  const cause=marginDropCause({parts:parts(),revenue:1000000},{parts:parts({ads:300000}),revenue:1000000});
  assert.deepEqual([cause.key,cause.before,cause.per100],['ads',30,50]);
  assert.equal(marginDropCause({parts:parts(),revenue:1000000},{parts:parts(),revenue:1000000}),null);
  assert.equal(marginCause(parts(),0),null);
});

test('the list goes by urgency, then what blocks, then money',()=>{
  const item=(id,kind,value)=>({id,kind,icon:'',title:id,detail:'',action:'',section:'',...(value?{amount:{value,label:''}}:{})});
  const sorted=[item('poco','warning',10),item('oportunidad','info',999),item('mucho','warning',500),item('frena','danger'),item('campaña','danger',50),item('stock','warning')].sort(byImportance).map(alert=>alert.id);
  assert.deepEqual(sorted,['frena','campaña','stock','mucho','poco','oportunidad']);
});

test('done and snoozed alerts hide and come back on their date or if they get worse',()=>{
  const at=margin=>find(input({metrics:{revenue:1000,profit:margin*10,margin,orders:30}}),'margin-low'),alert=at(6);
  const reads=withMarks({},alertKeys(alert),timedMark('done','2026-12-28'),'2026-12-28');
  assert.equal(Object.values(reads)[0],'done:2027-01-04');
  assert.equal(alertState(alert,reads,'2027-01-03'),'done');
  assert.equal(cameBack(alert,reads,'2027-01-03'),null);
  assert.equal(alertState(alert,reads,'2027-01-04'),'new');
  assert.equal(cameBack(alert,reads,'2027-01-04'),'done');
  assert.equal(alertState(at(2),reads,'2026-12-29'),'new','empeoró');
  // «Marcar todas como vistas» no la trae de vuelta; pasada la fecha sí se puede marcar como vista.
  assert.equal(alertState(alert,withMarks(reads,alertKeys(alert),'seen','2026-12-29'),'2026-12-29'),'done');
  assert.equal(alertState(alert,withMarks(reads,alertKeys(alert),'seen','2027-01-05'),'2027-01-05'),'seen');
  assert.equal(alertState(alert,withoutMarks(reads,alertKeys(alert)),'2026-12-29'),'new');
  assert.equal(marksToLower([at(9)],['margin-low'],reads)[0].state,'done:2027-01-04','al mejorar conserva la fecha');
  assert.ok(isHidden('snoozed')&&isHidden('dismissed')&&!isHidden('seen')&&!isHidden('new'));
  for(const good of ['seen','dismissed','snoozed:2027-01-04'])assert.ok(ALERT_MARK.test(good));
  for(const bad of ['new','done','done:hoy','seen:2027-01-04'])assert.ok(!ALERT_MARK.test(bad));
});

test('ad advice waits for enough sales and stays quiet while Meta has the account stopped',()=>{
  const ad=(name,purchases,extra={})=>({adId:name,name,campaign:'Ventas',adset:'Frío',status:'ACTIVE',kind:'video',thumbnail:null,spend:100000,impressions:10000,linkClicks:150,purchases,purchaseValue:600000,purchasesClick:purchases,purchaseValueClick:600000,videoViews3s:3000,thruplays:600,budget:{id:'1',level:'conjunto',period:'día',amount:9600},...extra});
  const base={campaigns:[],margin:.6,averageTicket:50000,periodText:'en los últimos 30 días',money};
  assert.equal(creativeActions({...base,ads:[ad('Siete',7)]}).length,0);
  const [scale]=creativeActions({...base,ads:[ad('Doce',12)]});
  assert.match(scale.detail,/su conjunto tiene \$ 9\.600 por día: probá con \$ 11\.520/);
  assert.equal(scale.focus,'Doce');
  assert.equal(creativeActions({...base,stopped:true,ads:[ad('Doce',12),ad('Malo',0,{purchaseValue:0})]}).length,0);
});

test('opportunities: carts, stock that does not move and taxes, only when there is something to do',()=>{
  const row=(variant_id,units_sold,stock,extra={})=>({variant_id,provider:'tiendanube',product_name:`Producto ${variant_id}`,stock,units_sold,effective_cost:1000,...extra});
  const taxSetup={status:'pending',percent:0,confirmedAt:null,snoozedUntil:null,base:1000000,current:0,orders:30};
  const list=opportunities({carts:{pendingContact:11,pendingContactValue:942162},products:[row(1,0,68),row(2,0,5),row(3,10,40),row(4,0,0)],stockLinks:[],taxSetup,money});
  assert.deepEqual(list.map(item=>item.id),['taxes','carts','dead-stock']);
  assert.match(list[0].detail,/\$ 35\.000 menos/);
  assert.equal(list[1].amount.value,942162);
  assert.equal(list[2].amount.value,73000);
  assert.match(list[2].detail,/Producto 1: 68 unidades, \$ 68\.000/);
  for(const item of list)assert.equal(item.kind,'info','no suman a la campanita');
  assert.deepEqual(opportunities({carts:{pendingContact:0,pendingContactValue:0},products:[row(3,10,40)],stockLinks:[],taxSetup:{...taxSetup,snoozedUntil:'2999-01-01'},money}),[]);
  assert.deepEqual(opportunities({carts:null,products:null,stockLinks:[],taxSetup:null,money}),[]);
});

test('10.000 as minimum spend is ten thousand',()=>{
  assert.equal(amountFromText('10.000'),10000);
  assert.equal(amountFromText('7,5'),7.5);
});
