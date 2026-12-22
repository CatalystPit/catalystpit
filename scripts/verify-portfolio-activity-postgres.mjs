// Actual shipped SQL over disposable in-process PostgreSQL; no production credentials or writes.
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {sql} from 'drizzle-orm';
import * as math from '../src/lib/portfolio/portfolio-math.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
function fixture(file,names,deps){const source=readFileSync(new URL('../src/'+file,import.meta.url),'utf8').replace(/^import [^;]+;/gm,'').replace(/^export /gm,'');return Function(...Object.keys(deps),source+'\nreturn {'+names+'}')(...Object.values(deps));}
const pg=new PGlite(),db=drizzle(pg),deps={db,sql,...math};
try{
  const store=fixture('lib/portfolio/portfolio-store.js','ensurePortfolioTables,createPortfolio,listPositions,ownsPortfolio,addPosition,deletePortfolio',deps);
  const ledger=fixture('lib/portfolio/portfolio-activity.js','ensureActivityTable,portfolioActivity,recordPortfolioActivity',{...deps,...store});
  await store.ensurePortfolioTables();const {portfolio:a}=await store.createPortfolio('alice','Alice','free');const {portfolio:b}=await store.createPortfolio('bob','Bob','free');
  await store.addPosition('alice',a.id,{ticker:'ABC',shares:10,avgCost:100});await store.addPosition('bob',b.id,{ticker:'ABC',shares:100,avgCost:10});
  const request=(kind,n,rest)=>({kind,ticker:'ABC',date:'2025-01-02',requestId:`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`,...rest});
  assert.equal(await ledger.portfolioActivity('bob',a.id),null);assert.equal((await ledger.recordPortfolioActivity('bob',a.id,request('sale',1,{shares:3,price:125}))).error,'not_found');
  const buy=request('buy',1,{shares:10,price:200});assert.equal((await ledger.recordPortfolioActivity('alice',a.id,buy)).ok,true);assert.equal((await store.listPositions('alice',a.id))[0].shares,20);assert.equal((await store.listPositions('alice',a.id))[0].avgCost,150);
  const purchase=request('buy',2,{ticker:'NEW',shares:4,price:50});assert.equal((await ledger.recordPortfolioActivity('alice',a.id,purchase)).ok,true);assert.equal((await store.listPositions('alice',a.id)).find(p=>p.ticker==='NEW').shares,4);
  const sell=request('sale',3,{shares:3,price:200});assert.equal((await ledger.recordPortfolioActivity('alice',a.id,sell)).ok,true);assert.equal((await ledger.recordPortfolioActivity('alice',a.id,sell)).replayed,true);assert.equal((await store.listPositions('alice',a.id)).find(p=>p.ticker==='ABC').shares,17);
  assert.equal((await ledger.recordPortfolioActivity('alice',a.id,request('sale',4,{shares:18,price:200}))).error,'input');
  const div=request('dividend',5,{amount:45});assert.equal((await ledger.recordPortfolioActivity('alice',a.id,div)).ok,true);assert.equal((await ledger.recordPortfolioActivity('alice',a.id,div)).replayed,true);
  // Force a journal insert failure; the holding update must roll back with it.
  await pg.exec("alter table portfolio_activity add constraint refuse_rollback check (request_id<>'00000000-0000-0000-0000-000000000006')");
  await assert.rejects(ledger.recordPortfolioActivity('alice',a.id,request('sale',6,{shares:1,price:175})));assert.equal((await store.listPositions('alice',a.id)).find(p=>p.ticker==='ABC').shares,17);
  const finish=request('sale',7,{shares:17,price:125});assert.equal((await ledger.recordPortfolioActivity('alice',a.id,finish)).ok,true);assert.equal((await store.listPositions('alice',a.id)).some(p=>p.ticker==='ABC'),false);assert.equal((await ledger.recordPortfolioActivity('alice',a.id,finish)).replayed,true);
  const data=await ledger.portfolioActivity('alice',a.id);assert.equal(data.summary.buys,2);assert.equal(data.summary.sales,2);assert.equal(data.summary.dividends,1);assert.equal(data.summary.realized,150-425);assert.equal(data.summary.dividendCash,45);assert.equal(data.rows.length,5);
  assert.equal((await store.listPositions('bob',b.id))[0].shares,100);assert.equal((await ledger.portfolioActivity('bob',b.id)).rows.length,0);
  await store.deletePortfolio('alice',a.id);assert.equal((await pg.query('select count(*)::int as n from portfolio_activity')).rows[0].n,0);
  console.log('PASS — isolated PostgreSQL portfolio journal: owner scope, weighted purchase, partial/full sale, idempotency, income, atomic rollback, cascade');
}finally{await pg.close();}
