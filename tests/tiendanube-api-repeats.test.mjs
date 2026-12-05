import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {tiendanubeSyncDue,TIENDANUBE_SAFETY_SYNC_MS} from '../lib/connection-health.ts';

// Tiendanube (homologación, 4/12/2026): Rentia pedía el mismo pedido una y otra vez.
const source=readFileSync(new URL('../db/database.ts',import.meta.url),'utf8');
const sqlOf=name=>source.split(`export async function ${name}`)[1].match(/prepare\("([^"]+)"\)/)[1];
const MAX_ATTEMPTS=Number(source.match(/SOURCE_COMMISSION_MAX_ATTEMPTS=(\d+)/)[1]);
const RECENT_MS=2*24*60*60*1000;
const iso=ms=>new Date(ms).toISOString();
// The same statement recordSourceCommissionMiss runs, with or without a live payment.
const missTemplate=source.split('export async function recordSourceCommissionMiss')[1].match(/prepare\(`([^`]+)`\)/)[1];
function recordMiss(db,{orderId,now,live=false}) {
  const paidSeen=live?'COALESCE(source_commission_paid_seen_at,?)':'source_commission_paid_seen_at';
  const sql=missTemplate.split('${paidSeen}').join(paidSeen);
  const at=iso(now),stale=iso(now-RECENT_MS);
  db.prepare(sql).run(...(live?[at,at,MAX_ATTEMPTS,at,stale,'u','tiendanube',orderId]:[at,MAX_ATTEMPTS,stale,'u','tiendanube',orderId]));
}

function ordersDb() {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE orders (user_id TEXT,provider TEXT,external_order_id TEXT,currency TEXT,payment_status TEXT,status TEXT,source_commission_cost REAL,source_commission_checked_at TEXT,source_created_at TEXT,source_commission_attempts INTEGER NOT NULL DEFAULT 0,source_commission_final INTEGER NOT NULL DEFAULT 0,source_commission_paid_seen_at TEXT)');
  return db;
}

test('an order without a reported charge is asked a few times and then never again',()=>{
  const db=ordersDb();
  const start=Date.parse('2026-12-04T12:00:00.000Z');
  db.prepare("INSERT INTO orders (user_id,provider,external_order_id,currency,payment_status,status,source_created_at) VALUES ('u','tiendanube','new','ARS','paid','open',?)").run(iso(start-60_000));
  const awaiting=db.prepare(sqlOf('getOrdersAwaitingSourceCommission'));
  let calls=0;
  // A run every 6 hours (cron + panel safety net) during ten days.
  for (let run=0;run<40;run++) {
    const now=start+run*6*60*60*1000;
    for (const row of awaiting.all('u','tiendanube',iso(now-6*60*60*1000+1),20)) {
      calls++;
      recordMiss(db,{orderId:row.external_order_id,now});
    }
  }
  assert.equal(calls,MAX_ATTEMPTS);
  assert.equal(db.prepare("SELECT source_commission_final AS f FROM orders WHERE external_order_id='new'").get().f,1);
  db.close();
});

test('an old order is closed after a single check and an imported charge is never asked again',()=>{
  const db=ordersDb();
  const now=Date.parse('2026-12-04T12:00:00.000Z');
  const insert=db.prepare("INSERT INTO orders (user_id,provider,external_order_id,currency,payment_status,status,source_commission_cost,source_created_at) VALUES ('u','tiendanube',?,'ARS','paid','open',?,?)");
  insert.run('old',null,iso(now-30*24*60*60*1000));
  insert.run('charged',120,iso(now-60_000));
  recordMiss(db,{orderId:'old',now});
  const awaiting=db.prepare(sqlOf('getOrdersAwaitingSourceCommission'));
  assert.deepEqual(awaiting.all('u','tiendanube',iso(now+365*24*60*60*1000),20),[]);
  db.close();
});

test('a sale paid days after it was created keeps all its retries from the moment it was paid',()=>{
  const db=ordersDb();
  const paidAt=Date.parse('2026-12-04T12:00:00.000Z');
  // Created on Monday, paid on Thursday: the paid webhook is the first check.
  db.prepare("INSERT INTO orders (user_id,provider,external_order_id,currency,payment_status,status,source_created_at) VALUES ('u','tiendanube','late','ARS','paid','open',?)").run(iso(paidAt-3*24*60*60*1000));
  recordMiss(db,{orderId:'late',now:paidAt,live:true});
  const awaiting=db.prepare(sqlOf('getOrdersAwaitingSourceCommission'));
  let calls=1;
  for (let run=1;run<40;run++) {
    const now=paidAt+run*6*60*60*1000;
    for (const row of awaiting.all('u','tiendanube',iso(now-6*60*60*1000+1),20)) { calls++; recordMiss(db,{orderId:row.external_order_id,now}); }
  }
  assert.equal(calls,MAX_ATTEMPTS);
  db.close();
});

test('events that arrive together for one sale ask for its payment only once',()=>{
  const db=ordersDb();
  const now=Date.parse('2026-12-04T11:12:03.000Z');
  db.prepare("INSERT INTO orders (user_id,provider,external_order_id,currency,payment_status,status,source_created_at) VALUES ('u','tiendanube','2140975960','ARS','paid','open',?)").run(iso(now));
  const claim=db.prepare(sqlOf('claimSourceCommissionCheck'));
  const sixHours=6*60*60*1000;
  // order/created, order/paid and order/updated within two seconds, then fulfillment updates.
  const moments=[0,1100,1600,34*60_000,97*60_000,124*60_000];
  const claimed=moments.filter(offset=>claim.run(iso(now+offset),'u','tiendanube','2140975960',iso(now+offset-sixHours)).changes>0);
  assert.deepEqual(claimed,[0]);
  db.close();
});

test('with webhooks active the panel only reviews the store every 6 hours',()=>{
  const now=Date.parse('2026-12-04T12:00:00.000Z');
  const active={status:'success',webhook_status:'active',last_completed_at:iso(now-20*60_000)};
  assert.equal(tiendanubeSyncDue(active,now),false);
  assert.equal(tiendanubeSyncDue({...active,last_completed_at:iso(now-TIENDANUBE_SAFETY_SYNC_MS)},now),true);
  // Without working webhooks the panel keeps the 15-minute refresh.
  assert.equal(tiendanubeSyncDue({...active,webhook_status:'error'},now),true);
  assert.equal(tiendanubeSyncDue({...active,status:'error'},now),true);
  assert.equal(tiendanubeSyncDue(null,now),true);
});
