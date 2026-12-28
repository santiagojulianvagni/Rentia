import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

// Mercado Pago de la tienda: las cuentas sobre los pagos (lib/mercadopago-money.ts) y el armado del
// permiso (lib/mercadopago-oauth.ts). Sin red ni base de datos.
const mp=await import('../lib/mercadopago-money.ts');
const oauth=await import('../lib/mercadopago-oauth.ts');

// 20 de diciembre de 2026, 15:00 en Argentina.
const NOW=new Date('2026-12-20T18:00:00.000Z');
const close=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<0.005,`${message??''} ${actual} ≠ ${expected}`);
let seq=1000;
const pay=(over={})=>({id:++seq,status:'approved',currency_id:'ARS',marketplace:'NONE',date_created:'2026-12-10T12:00:00.000-03:00',date_approved:'2026-12-10T12:00:00.000-03:00',date_last_updated:'2026-12-10T12:00:00.000-03:00',
  money_release_date:'2026-12-24T12:00:00.000-03:00',money_release_status:'pending',transaction_amount:10000,transaction_amount_refunded:0,
  transaction_details:{net_received_amount:9000},fee_details:[{type:'mercadopago_fee',amount:700,fee_payer:'collector'},{type:'financing_fee',amount:300,fee_payer:'collector'}],...over});
const parse=list=>list.map(mp.parsePayment).filter(Boolean);
const summary=(list,extra={})=>mp.summarizeMercadoPago({payments:parse(list),now:NOW,...extra});
// Diciembre en hora argentina.
const SINCE='2026-12-01T03:00:00.000Z',UNTIL='2027-01-01T03:00:00.000Z';
const period=(list,since=SINCE,until=UNTIL)=>mp.summarizePeriod(parse(list),since,until);

test('a payment keeps only what Rentia uses; collector fees by type, payer fees and junk ids are left out',()=>{
  const parsed=mp.parsePayment(pay({fee_details:[{type:'mercadopago_fee',amount:'700',fee_payer:'collector'},{type:'financing_fee',amount:500,fee_payer:'payer'},{type:'application_fee',amount:120}],description:'Crema hidratante 50 ml',order:{type:'mercadolibre'}}));
  assert.deepEqual(parsed.fees,[{type:'processing',name:'mercadopago_fee',amount:700},{type:'platform',name:'application_fee',amount:120}],'el cargo que paga el comprador no es costo del vendedor');
  assert.equal(parsed.meli,true,'una orden de Mercado Libre cuenta como venta de Mercado Libre');
  assert.equal(parsed.net,9000);
  assert.equal(parsed.approved,'2026-12-10T15:00:00.000Z','las fechas quedan en UTC');
  const buyer=mp.parsePayment(pay({payer:{email:'compra@example.invalid',first_name:'Ana'},external_reference:'1234567'}));
  assert.equal(buyer.reference,'1234567');
  assert.ok(!JSON.stringify(buyer).includes('example.invalid')&&!JSON.stringify(buyer).includes('Ana'),'nada de quien pagó');
  assert.equal(mp.parsePayment({id:'abc'}),null);
  assert.equal(mp.parsePayment(null),null);
  assert.equal(mp.parsePayment(pay({transaction_details:{}})).net,null,'sin neto no se inventa');
});

test('charges_details wins over fee_details, discounts what was given back and keeps taxes apart',()=>{
  const parsed=mp.parsePayment(pay({charges_details:[
    {name:'mercadopago_fee',type:'fee',accounts:{from:'collector',to:'mp'},amounts:{original:800,refunded:200}},
    {name:'financing_fee',type:'fee',accounts:{from:'payer',to:'mp'},amounts:{original:900,refunded:0}},
    {name:'tax_withholding_sirtac-caba',type:'tax',accounts:{from:'collector',to:'mp'},amounts:{original:150,refunded:0}},
    {name:'tax_payer',type:'tax',accounts:{from:'payer',to:'mp'},amounts:{original:99,refunded:0}},
  ]}));
  assert.deepEqual(parsed.fees,[{type:'processing',name:'mercadopago_fee',amount:600}]);
  assert.deepEqual(parsed.deductions,[{name:'tax_withholding_sirtac-caba',amount:150}]);
  // Si charges_details solo trae impuestos, la comisión sale de fee_details.
  const mixed=mp.parsePayment(pay({charges_details:[{name:'iva',type:'tax',accounts:{from:'collector'},amounts:{original:50}}]}));
  assert.equal(mixed.fees.length,2);assert.equal(mixed.deductions.length,1);
});

test('fee names map to what the panel shows',()=>{
  assert.equal(mp.feeType('mercadopago_fee'),'processing');
  assert.equal(mp.feeType('financing_fee'),'financing');
  assert.equal(mp.feeType('application_fee'),'platform');
  assert.equal(mp.feeType('shipping_fee'),'shipping');
  assert.equal(mp.feeType('coupon_fee'),'other');
  assert.equal(mp.feeType('third_payment'),'platform','el costo por transacción de Tiendanube');
  assert.equal(mp.deductionLabel('tax_withholding-caba'),'Retención de Ingresos Brutos');
  assert.equal(mp.deductionLabel('tax_withholding_sirtac_sobretasa-chubut'),'Retención de Ingresos Brutos');
  assert.ok(Object.values(mp.FEE_LABELS).every(label=>typeof label==='string'&&label.length>3));
  assert.equal(mp.deductionLabel('tax_withholding_sirtac-caba'),'Retención de Ingresos Brutos');
  assert.equal(mp.deductionLabel('tax_withholding_collector-debitos_creditos'),'Impuesto a los débitos y créditos');
  assert.equal(mp.deductionLabel('tax_withholding_iva'),'Retención de IVA');
  assert.equal(mp.deductionLabel('algo_nuevo'),'Algo nuevo','lo que no se reconoce se muestra como lo llama Mercado Pago');
  assert.equal(mp.deductionLabel(''),'Otro descuento');
});

test('money to be released: next 60 days by Argentine day, net of refunds, only approved and not yet released',()=>{
  const result=summary([
    pay({money_release_date:'2026-12-21T23:30:00.000-03:00',transaction_details:{net_received_amount:9000}}),
    // 22/12 01:00 en UTC es 21/12 22:00 en Argentina: mismo día que el anterior.
    pay({money_release_date:'2026-12-22T01:00:00.000Z',transaction_details:{net_received_amount:4000},transaction_amount:5000,transaction_amount_refunded:1000}),
    pay({money_release_date:'2027-01-19T10:00:00.000-03:00',transaction_details:{net_received_amount:2000}}),
    pay({money_release_date:'2027-02-19T10:00:00.000-03:00',transaction_details:{net_received_amount:7777}}),
    pay({status:'rejected',money_release_date:'2026-12-23T10:00:00.000-03:00'}),
    pay({money_release_status:'released',money_release_date:'2026-12-23T10:00:00.000-03:00'}),
    pay({currency_id:'USD',money_release_date:'2026-12-23T10:00:00.000-03:00'}),
  ]);
  assert.deepEqual(result.releases.days.map(day=>[day.date,day.amount,day.payments]),[['2026-12-21',12000,2],['2027-01-19',2000,1]],'el 19/2 ya pasa los 60 días; el de enero (plazo largo) entra');
  assert.equal(result.releases.total,14000);
  assert.equal(result.today,'2026-12-20');
});

test('where the money went in a period: fees, withholdings and what is left always add up',()=>{
  const result=period([
    pay(),
    pay({transaction_amount:20000,transaction_details:{net_received_amount:18000},charges_details:[
      {name:'mercadopago_fee',type:'fee',accounts:{from:'collector'},amounts:{original:1500}},{name:'coupon_fee',type:'fee',accounts:{from:'collector'},amounts:{original:200}},
      {name:'sirtac',type:'tax',accounts:{from:'collector'},amounts:{original:100}}]}),
    pay({marketplace:'MELI',fee_details:[{type:'mercadopago_fee',amount:5000,fee_payer:'collector'}]}),
    pay({date_approved:'2026-11-30T23:59:00.000-03:00'}),
    pay({status:'refunded',transaction_amount_refunded:10000}),
    pay({status:'in_mediation'}),
    pay({transaction_amount_refunded:2000}),
    pay({currency_id:'USD'}),
  ]);
  assert.equal(result.payments,4,'tres aprobadas y una en reclamo');
  assert.equal(result.collected,50000);
  assert.deepEqual(result.fees.map(row=>[row.label,row.amount]),[['Comisión de Mercado Pago',3600],['Costo de las cuotas sin interés',900],['Otro cargo: Coupon fee',200]],'el cargo desconocido se muestra con su nombre');
  assert.equal(result.feeTotal,4700);assert.equal(result.processing,3600);close(result.rate,4700/50000);
  assert.deepEqual(result.deductions.map(row=>[row.label,row.amount]),[['Retención de Ingresos Brutos',100]]);
  assert.equal(result.unnamed,200,'20000−18000−1700−100: retenido sin detalle');
  assert.equal(result.partialRefunds,2000);
  assert.equal(result.kept,50000-4700-300-2000);
  assert.equal(result.otherCurrency,1);
  assert.equal(result.releaseDays,14,'del 10/12 al 24/12');
  assert.deepEqual([period([]).collected,period([]).rate,period([]).kept],[0,null,0]);
});

test('payments saved before a charge had a name take the name learnt later',()=>{
  const [saved]=parse([pay()]);saved.fees=[{type:'processing',name:'mercadopago_fee',amount:761},{type:'other',name:'third_payment',amount:100}];
  const result=mp.summarizePeriod([saved],SINCE,UNTIL);
  assert.deepEqual(result.fees.map(row=>[row.type,row.label,row.amount]),[['processing','Comisión de Mercado Pago',761],['platform','Cargo de la plataforma donde vendiste',100]]);
  assert.equal(result.processing,761,'la cuenta de cobrar más tarde usa solo lo de Mercado Pago');
});

test('a period starts and ends at Argentine midnight, and any range works',()=>{
  const list=[pay({date_approved:'2026-12-01T00:00:00.000-03:00'}),pay({date_approved:'2026-11-30T23:59:59.000-03:00'}),pay({date_approved:'2026-12-31T23:59:59.000-03:00'})];
  assert.equal(period(list).payments,2);
  assert.equal(period(list,'2026-11-01T03:00:00.000Z',SINCE).payments,1);
});

test('the real cost of each sale: commission apart from withholdings, never invented',()=>{
  const cost=over=>mp.paymentCost(mp.parsePayment(pay(over)));
  assert.deepEqual(cost({transaction_details:{net_received_amount:8800}}),{commission:1000,withheld:200});
  assert.deepEqual(cost({}),{commission:1000,withheld:0});
  assert.deepEqual(cost({transaction_amount_refunded:3000,transaction_details:{net_received_amount:5000}}),{commission:1000,withheld:0},'con devolución, lo que falta no es retención');
  assert.equal(cost({fee_details:[]}),null,'descontó algo y no dijo qué: no se da por real');
  assert.equal(cost({fee_details:[],transaction_details:{}}),null);
  assert.deepEqual(cost({fee_details:[],transaction_details:{net_received_amount:10000}}),{commission:0,withheld:0});
});

test('each payment goes with one sale: by reference, or same exact amount and nearest time',()=>{
  const p=(id,amount,approved,reference='')=>({id,amount,approved,reference}),o=(id,total,created)=>({provider:'tiendanube',id,total,created});
  const links=mp.matchPayments([
    p('1',5000,'2026-12-10T12:01:00Z'),p('2',5000,'2026-12-10T18:00:30Z'),p('3',7000.1,'2026-12-10T12:00:00Z'),p('4',9000,'2026-12-20T12:00:00Z'),
    p('5',8000,'2026-12-14T12:00:00Z'),p('6',3000,'2026-12-10T12:00:00Z','900100'),p('7',5000,'2026-12-10T12:02:00Z'),
  ],[
    o('B',5000,'2026-12-10T18:00:00Z'),o('A',5000,'2026-12-10T12:00:00Z'),o('C',7000.1,'2026-12-10T12:00:20Z'),o('D',9000,'2026-12-10T12:00:00Z'),
    o('E',8000,'2026-12-11T12:00:00Z'),o('900200',3000,'2026-12-10T12:00:00Z'),o('900100',3000,'2026-12-09T08:00:00Z'),
  ]);
  const map=Object.fromEntries(links.map(link=>[link.paymentId,link.orderId]));
  assert.deepEqual(map,{1:'A',2:'B',3:'C',5:'E',6:'900100'});
  assert.equal(map[4],undefined,'diez días después no es la misma venta');
  assert.equal(map[7],undefined,'sin una venta libre queda sin vincular');
  assert.equal(new Set(links.map(link=>link.orderId)).size,links.length);
});

test('getting paid later: monthly saving against the offered rate, and the money left waiting',()=>{
  const base={collected:1_200_000,processing:91_320,plusIva:true,days:18};
  const result=mp.laterPayout({...base,offeredPercent:4});
  close(result.offeredRate,.0484);close(result.saving,91_320-58_080);close(result.waiting,720_000);
  assert.ok(mp.laterPayout({...base,offeredPercent:7}).saving<0);
  close(mp.laterPayout({...base,offeredPercent:4,plusIva:false}).saving,43_320);
  assert.equal(mp.laterPayout({...base,collected:0,offeredPercent:4}),null);
});

test('refunds, and chargebacks are counted in the period they happen',()=>{
  const result=period([
    pay({status:'refunded',transaction_amount_refunded:10000,refunds:[{id:1,amount:6000,date_created:'2026-12-05T10:00:00.000-03:00'},{id:2,amount:4000,date_created:'2026-11-28T10:00:00.000-03:00'}]}),
    pay({status:'refunded',transaction_amount:2500,transaction_amount_refunded:2500,date_last_updated:'2026-12-18T10:00:00.000-03:00'}),
    pay({status:'charged_back',transaction_amount:30000,date_last_updated:'2026-12-15T10:00:00.000-03:00'}),
    pay({status:'charged_back',transaction_amount:9999,date_last_updated:'2026-11-15T10:00:00.000-03:00'}),
    pay({status:'in_mediation',transaction_amount:55000}),
    pay({status:'in_mediation',transaction_amount:1000,marketplace:'MELI'}),
  ]);
  assert.deepEqual(result.refunds,{amount:8500,count:2});
  assert.deepEqual(result.chargebacks,{amount:30000,count:1});
});

test('Mercado Libre money is kept apart so Cashflow does not count it twice',()=>{
  const result=summary([
    pay({money_release_date:'2026-12-22T10:00:00.000-03:00',transaction_details:{net_received_amount:1000}}),
    pay({marketplace:'MELI',money_release_date:'2026-12-22T11:00:00.000-03:00',transaction_details:{net_received_amount:5000}}),
    pay({marketplace:'MELI',money_release_date:'2026-12-23T11:00:00.000-03:00',transaction_details:{net_received_amount:700}}),
  ]);
  assert.equal(result.releases.total,6700);
  assert.equal(result.releases.meliTotal,5700);
  assert.deepEqual(mp.mercadoPagoReceivableDays(result,'2026-12-20'),[{date:'2026-12-22',amount:1000,orders:1}]);
  assert.deepEqual(mp.mercadoPagoReceivableDays(result,'2026-12-22'),[],'el día que ya llegó no es por cobrar');
  assert.deepEqual(mp.mercadoPagoReceivableDays(null,'2026-12-20'),[]);
});

test('without net amount the money left is estimated with the fees, and it is flagged',()=>{
  const result=summary([pay({transaction_details:{},transaction_amount:10000})]);
  assert.equal(result.releases.total,9000);
  assert.equal(result.releases.estimated,1);
  assert.deepEqual(mp.paymentNet(mp.parsePayment(pay({transaction_amount_refunded:20000}))),{amount:0,estimated:false},'nunca negativo');
});

test('the same payment in both searches counts once (the newest version)',()=>{
  const a=pay({id:77,transaction_details:{net_received_amount:1000},date_last_updated:'2026-12-10T10:00:00.000-03:00'});
  const b={...a,transaction_details:{net_received_amount:800},date_last_updated:'2026-12-12T10:00:00.000-03:00'};
  const result=summary([a,b]);
  assert.equal(result.releases.total,800);
  assert.equal(result.releases.payments,1);
});

test('balance only when Mercado Pago sends a number; stored summary reads back or is ignored',()=>{
  assert.deepEqual(mp.parseBalance({available_balance:412380.5,unavailable_balance:55000,total_amount:467380.5}),{available:412380.5,unavailable:55000,total:467380.5});
  assert.equal(mp.parseBalance({message:'not found'}),null);
  assert.equal(mp.parseBalance(null),null);
  const result=summary([pay()],{balance:{available:1,unavailable:0,total:1},partial:true});
  assert.equal(result.partial,true);
  assert.deepEqual(mp.readSummary(JSON.stringify(result)),result);
  assert.equal(mp.readSummary('{"version":2}'),null);
  assert.equal(mp.readSummary('roto'),null);
  assert.equal(mp.readSummary(null),null);
});

test('OAuth: authorization URL, redirect URI and token parsing (Rentia billing token is never used)',()=>{
  const env={MP_OAUTH_CLIENT_ID:'123',MP_OAUTH_CLIENT_SECRET:'s',TOKEN_ENCRYPTION_KEY:'k',RENTIA_PUBLIC_ORIGIN:'https://www.rentiaapp.com/',MERCADOPAGO_ACCESS_TOKEN:'APP_USR-rentia'};
  assert.equal(oauth.mercadoPagoConnectConfigured(env),true);
  assert.equal(oauth.mercadoPagoConnectConfigured({...env,MP_OAUTH_CLIENT_SECRET:''}),false);
  assert.equal(oauth.mercadoPagoConnectConfigured({MERCADOPAGO_ACCESS_TOKEN:'APP_USR-rentia',TOKEN_ENCRYPTION_KEY:'k'}),false,'el token del cobro de Rentia no habilita la conexión de tiendas');
  const redirect=oauth.mercadoPagoRedirectUri('https://preview.example/panel',env);
  assert.equal(redirect,'https://www.rentiaapp.com/api/integrations/mercadopago/callback');
  const url=oauth.mercadoPagoAuthorizeUrl('abc',redirect,env);
  assert.equal(url.origin+url.pathname,'https://auth.mercadopago.com.ar/authorization');
  assert.deepEqual(Object.fromEntries(url.searchParams),{client_id:'123',response_type:'code',platform_id:'mp',state:'abc',redirect_uri:redirect});
  const now=Date.parse('2026-12-20T00:00:00Z');
  const tokens=oauth.parseTokenResponse({access_token:'APP_USR-x',refresh_token:'TG-y',expires_in:15552000,user_id:987654,scope:'read offline_access',live_mode:true},now);
  assert.equal(tokens.userId,'987654');assert.equal(tokens.expiresAt,new Date(now+15552000*1000).toISOString());
  assert.throws(()=>oauth.parseTokenResponse({access_token:'x',user_id:1}),/invalid_response/);
  assert.equal(oauth.tokenErrorCode(400,{error:'invalid_grant'}),'invalid_grant');
  assert.equal(oauth.tokenErrorCode(429,{}),'rate_limit');
  assert.equal(oauth.tokenNeedsRefresh('2027-01-10T00:00:00Z',Date.parse('2026-12-20T00:00:00Z'),30),true);
  assert.equal(oauth.tokenNeedsRefresh('2027-06-10T00:00:00Z',Date.parse('2026-12-20T00:00:00Z'),30),false);
  assert.equal(oauth.tokenNeedsRefresh('basura',0,1),true);
});

test('a key pasted with spaces around still connects',async()=>{
  const before={...process.env};
  Object.assign(process.env,{MP_OAUTH_CLIENT_ID:' 123\n',MP_OAUTH_CLIENT_SECRET:' secreto \n',TOKEN_ENCRYPTION_KEY:'k'});
  try {
    const sent=[];
    const fetcher=async(_url,init)=>{sent.push(JSON.parse(init.body));return Response.json({access_token:'a',refresh_token:'r',user_id:1,expires_in:60});};
    await oauth.exchangeMercadoPagoCode('code','https://www.rentiaapp.com/x',fetcher);
    await oauth.refreshMercadoPagoToken('r',fetcher);
    assert.deepEqual(sent.map(body=>[body.client_id,body.client_secret]),[['123','secreto'],['123','secreto']]);
    assert.equal(new URL(oauth.mercadoPagoAuthorizeUrl('s','https://www.rentiaapp.com/x')).searchParams.get('client_id'),'123');
  } finally { for (const key of ['MP_OAUTH_CLIENT_ID','MP_OAUTH_CLIENT_SECRET','TOKEN_ENCRYPTION_KEY']) if (before[key]===undefined) delete process.env[key]; else process.env[key]=before[key]; }
});

test('incoming transfers and own deposits are not sales: shown apart, out of every other number',()=>{
  const plain={fee_details:[],money_release_status:'released',money_release_date:'2026-12-10T12:00:00.000-03:00'};
  const transfer=(amount,over={})=>pay({...plain,transaction_amount:amount,transaction_details:{net_received_amount:amount},description:'Bank Transfer',...over});
  const sale=pay({money_release_status:'released',money_release_date:'2026-12-10T12:00:00.000-03:00',description:'Desodorante'});
  const list=[
    sale,
    transfer(250000,{operation_type:'money_transfer'}),
    transfer(25000,{operation_type:'account_fund',description:null}),
    // Sin un tipo de operación claro: se reconoce por el nombre y porque no tiene cargos.
    transfer(28000,{operation_type:'regular_payment'}),
    // Todavía sin liberar, rechazada o del mes pasado: tampoco ensucian los números.
    transfer(7000,{operation_type:'money_transfer',money_release_date:'2026-12-24T12:00:00.000-03:00',money_release_status:'pending'}),
    transfer(9000,{operation_type:'money_transfer',status:'rejected'}),
    transfer(9000,{operation_type:'money_transfer',date_approved:'2026-11-29T12:00:00.000-03:00'}),
  ];
  const result=period(list);
  assert.deepEqual(result.transfers,{amount:310000,count:4});
  assert.equal(result.collected,10000);assert.equal(result.payments,1);assert.equal(result.rate,0.1);
  assert.equal(result.kept,9000);
  assert.equal(summary(list).releases.total,0);
  // Una venta de la tienda pagada con transferencia tiene cargos: sigue siendo venta.
  const paidByTransfer=period([pay({description:'Bank Transfer',operation_type:'regular_payment'})]);
  assert.equal(paidByTransfer.payments,1);assert.deepEqual(paidByTransfer.transfers,{amount:0,count:0});
});
