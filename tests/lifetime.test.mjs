import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);throw error;}}});
const {customerWorth,ifTheyReturned,lifetimeStart}=await import('../lib/lifetime.ts');
const {lifetimeBook,recoveredText}=await import('../lib/lifetime-book.ts');

const NOW=Date.parse('2026-12-29T15:00:00Z'),START='2026-01-01';
let id=0;
const buy=(who,day,profit,extra={})=>({provider:'tiendanube',orderId:String(++id),customerKey:who,createdAt:`${day}T15:00:00Z`,firstOrderAt:null,total:1000,profit,...extra});
const withFirst=orders=>{const first=new Map();for(const order of [...orders].sort((a,b)=>a.createdAt<b.createdAt?-1:1)){const key=`${order.provider}:${order.customerKey}`;if(!first.has(key))first.set(key,order.createdAt);}return orders.map(order=>({...order,firstOrderAt:order.firstOrderAt||first.get(`${order.provider}:${order.customerKey}`)}));};
const view=(orders,ads=[],more={})=>customerWorth({orders:withFirst(orders),ads,start:START,now:NOW,...more});
const near=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-6,`${value} ≠ ${expected}`);

test('the window is twelve whole months, or what the plan shows',()=>{
  assert.equal(lifetimeStart('2026-12-29'),'2026-01-01');
  assert.equal(lifetimeStart('2026-03-05'),'2025-04-01');
  assert.equal(lifetimeStart('2026-12-29','2026-10-10'),'2026-10-10');
  assert.equal(lifetimeStart('2026-12-29','2025-01-01'),'2026-01-01');
});

test('worth compares the same people with the ads that brought them',()=>{
  // Vieja compró por primera vez en 2025: ni cuenta como cliente ni suma lo que deja ahora.
  const data=view([buy('ana','2026-05-05',400),buy('ana','2026-07-01',300),buy('beto','2026-05-20',200),buy('vieja','2026-06-01',999,{firstOrderAt:'2025-11-01T12:00:00Z'})],[{date:'2025-12-31',spend:5000},{date:'2026-05-02',spend:300},{date:'2026-05-30',spend:200}]);
  assert.equal(data.total.customers,2);assert.equal(data.total.spend,500);
  near(data.total.first,300);near(data.total.later,150);near(data.total.worth,450);near(data.total.cost,250);near(data.total.left,200);
  assert.equal(data.repeat.rate,.5);assert.equal(data.repeat.days,null);
  assert.deepEqual(data.repeat.counts,[1,1,0]);
});

test('a sale without its cost leaves that person out of the average, not out of the count',()=>{
  const data=view([buy('ana','2026-05-05',400),buy('beto','2026-05-20',null)],[{date:'2026-05-02',spend:300}]);
  assert.equal(data.total.customers,2);assert.equal(data.total.known,1);near(data.total.worth,400);near(data.total.cost,150);
  assert.equal(view([buy('ana','2026-05-05',null)]).total.worth,null);
});

test('each month says when its ads were paid back',()=>{
  const data=view([
    buy('a','2026-03-05',100),                                  // cuesta 80: con la primera compra
    buy('b','2026-04-05',50),buy('b','2026-04-25',40),          // cuesta 80: el mismo mes
    buy('c','2026-05-05',50),buy('c','2026-07-25',40),          // cuesta 80: 2 meses después
    buy('d','2026-08-05',50),                                   // cuesta 80: todavía no
    buy('e','2026-09-05',50),                                   // sin publicidad
  ],['03','04','05','08'].map(month=>({date:`2026-${month}-10`,spend:80})));
  assert.equal(data.months[0].month,'2026-03');
  const row=month=>data.months.find(item=>item.month===`2026-${month}`);
  assert.deepEqual(['03','04','05','08','09'].map(month=>recoveredText(row(month))),['En la primera compra','El mismo mes','2 meses después','Todavía no',null]);
  // Un mes sin clientes queda en la lista: se ve el hueco.
  assert.equal(row('06').customers,0);assert.equal(row('06').cost,null);
  assert.equal(row('12').current,true);
  const may=data.cohorts.find(item=>item.month==='2026-05');
  assert.deepEqual(may.months.slice(0,4).map(item=>item.back),[0,0,1,0]);
  assert.deepEqual(may.months.slice(0,4).map(item=>item.value),[50,50,90,90]);
  assert.equal(may.small,true);assert.ok(!data.cohorts.some(item=>item.month==='2026-06'));
});

test('a late-night sale belongs to its Argentine month',()=>{
  const order={...buy('a','2026-04-01',100),createdAt:'2026-04-01T01:00:00Z'};
  assert.equal(view([order]).months[0].month,'2026-03');
});

test('what you can pay today uses the customers arriving now plus what the older ones left later',()=>{
  const orders=[];
  // 20 viejos: dejan 30 la primera vez y la mitad vuelve y deja 40 más (20 por cliente). 12 de este mes: dejan 60.
  for(let i=0;i<20;i++){orders.push(buy(`v${i}`,'2026-05-05',30));if(i%2)orders.push(buy(`v${i}`,'2026-06-20',40));}
  for(let i=0;i<12;i++)orders.push(buy(`n${i}`,'2026-12-10',60));
  const at=spend=>view(orders,[{date:'2026-12-05',spend}]).limit;
  near(at(480).first,60);near(at(480).later,20);near(at(480).max,80);near(at(480).good,40);
  assert.deepEqual([at(480),at(600),at(1200)].map(limit=>[Math.round(limit.now.cost),limit.state]),[[40,'g'],[50,'a'],[100,'r']]);
  assert.equal(at(480).now.days,30);
  // Sin publicidad hay tope, pero no hay nada que comparar.
  assert.equal(at(0).state,null);assert.equal(at(0).now.cost,null);
  // Con muy pocos clientes nuevos no se dice cuánto cuesta cada uno.
  assert.equal(view([buy('x','2026-12-10',60)],[{date:'2026-12-05',spend:90}]).limit.now.cost,null);
});

test('if more came back: what would have been left',()=>{
  const orders=[];for(let i=0;i<10;i++){orders.push(buy(`p${i}`,'2026-05-05',100));if(i<3)orders.push(buy(`p${i}`,'2026-06-10',50));}
  const {whatIf,total}=view(orders);
  near(whatIf.rate,.3);near(whatIf.perReturn,50);near(ifTheyReturned(whatIf,.3).worth,total.worth);
  const more=ifTheyReturned(whatIf,.5);near(more.extra,100);assert.equal(more.people,5);near(more.worth,125);
  assert.equal(view(orders.slice(0,4)).whatIf,null);
});

test('which product brings better customers',()=>{
  const orders=[],items=[];
  const add=(who,name,profit,again=0)=>{const order=buy(who,'2026-05-05',profit);orders.push(order);items.push({provider:'tiendanube',orderId:order.orderId,productId:name,name,quantity:1,revenue:1000});if(again)orders.push(buy(who,'2026-07-05',again));};
  for(let i=0;i<20;i++)add(`c${i}`,'Crema',100,i%2?60:0);
  for(let i=0;i<20;i++)add(`s${i}`,i%2?'Serum':' serum ',50);
  add('u','Único',900);
  const {products}=view(orders,[],{items,products:new Map([['tiendanube:Crema',{image:'foto'}]])});
  assert.deepEqual(products.rows.map(row=>[row.name.trim().toLowerCase(),row.customers,row.first,row.later,row.worth]),[['crema',20,100,30,130],['serum',20,50,0,50]]);
  assert.equal(products.best.name,'Crema');assert.equal(products.best.image,'foto');assert.equal(products.few,1);
});

test('nobody yet: nothing breaks',()=>{
  const data=view([],[{date:'2026-12-05',spend:90}]);
  assert.equal(data.total.customers,0);assert.equal(data.total.worth,null);assert.equal(data.total.cost,null);assert.equal(data.limit,null);assert.equal(data.whatIf,null);
  assert.deepEqual(data.cohorts,[]);
});

test('the Excel has every month with even columns',()=>{
  const sheets=lifetimeBook(view([buy('a','2026-10-05',100),buy('a','2026-12-05',30),buy('b','2026-12-05',90)],[{date:'2026-10-02',spend:120}]),text=>text,month=>month);
  assert.deepEqual(sheets.map(sheet=>sheet.rows.length),[3,0,2]);
  for(const sheet of sheets)for(const row of sheet.rows)assert.equal(row.length,sheet.headers.length);
  assert.equal(sheets[0].rows[0].at(-1),'2 meses después');
  assert.deepEqual(sheets[2].rows,[['2026-10',1,0,0,1],['2026-12',1,0,null,null]]);
});
