import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyBook, FORMAT_VERSION, parseBook, validateBook } from '../src/validate.js';
import { materializeDue, removeRecord, removeSchedule, replay } from '../src/ledger.js';
import { formatNumber, lastRecordedDay, metrics, seriesFor } from '../src/analytics.js';
import { seedLedger } from '../src/sample.js';

test('首次建账参考文件去除独占行注释后使用当前版本并可直接导入', () => {
  const raw = readFileSync(new URL('../docs/ledger-reference.jsonc', import.meta.url), 'utf8');
  const json = raw.replace(/^\s*\/\/[^\r\n]*(?:\r?\n|$)/gm, '');
  const example = JSON.parse(json);
  assert.equal(example.formatVersion, FORMAT_VERSION);
  assert.deepEqual(parseBook(json), example);
});

test('示例账本生成到期流水后，分币种年度统计可从 v0.4 文件重建', () => {
  const book=validateBook(seedLedger);
  assert.equal(materializeDue(book,'2026-12-01'),14);
  assert.deepEqual(metrics(book,'CNY','2026-12-01'),{total:781300,change:187100,profit:17500});
  assert.deepEqual(metrics(book,'USD','2026-12-01'),{total:5325,change:1125,profit:145});
  const copy=parseBook(JSON.stringify(book));
  assert.equal(materializeDue(copy,'2026-12-01'),0);
  assert.deepEqual(metrics(copy,'CNY','2026-12-01'),metrics(book,'CNY','2026-12-01'));
});
test('消费核对扣除投入理财的钱，估值差额只计投资收益',()=>{
  const book={...emptyBook(),accounts:[{id:'c',name:'活期',kind:'cash',currency:'CNY'},{id:'i',name:'理财',kind:'investment',currency:'CNY'}],records:[
    {id:'1',type:'balance',account:'c',at:'2025-11-01T08:00',amount:'20000'},
    {id:'2',type:'salary',cashAccount:'c',at:'2026-11-20T08:00',amount:'10000'},
    {id:'3',type:'balance',account:'i',at:'2026-11-20T08:01',amount:'0'},
    {id:'4',type:'buy',account:'i',cashAccount:'c',at:'2026-11-21T10:00',amount:'5000'},
    {id:'5',type:'balance',account:'c',at:'2026-11-30T20:00',amount:'22000'},
    {id:'6',type:'balance',account:'i',at:'2026-11-30T20:00',amount:'5100'}]};
  const s=replay(validateBook(book));
  assert.equal(s.events.reduce((sum,r)=>sum+r.expense,0),3000);
  assert.deepEqual(metrics(book,'CNY','2026-11-30'),{total:27100,change:7100,profit:100});
  const range={from:'2026-11-01',to:'2026-11-30'};
  const profit=seriesFor(book,book.accounts,range,'invest','CNY');
  assert.equal(profit[0].points[0].value,100);
  assert.deepEqual(profit[0].points[0].ids,['6']);
});
test('周期归属仅有已归属基线也能连续生成，手工核对优先且导入不会重复生成',()=>{
  const book={...emptyBook(),accounts:[{id:'x',kind:'private_equity',name:'公司'}],schedules:[
    {id:'p',type:'vest',account:'x',startDate:'2026-01-01',endDate:'2026-12-31',firstDue:'2026-03-31',intervalMonths:3,amount:'100'}],
    records:[{id:'check',type:'equity_balance',at:'2026-06-30T00:00',account:'x',vestedShares:'180'}]};
  const b=validateBook(book);
  assert.equal(materializeDue(b,'2026-10-01'),3);
  assert.equal(replay(b).balances.x,280);
  assert.equal(replay(b,'2026-06-30T23:59').balances.x,180);
  const copy=parseBook(JSON.stringify(b));
  assert.equal(materializeDue(copy,'2026-12-31'),1);
});
test('新旧股价、零价和换币独立回放，不改变总览参照日期',()=>{
  const s={...emptyBook(),accounts:[{id:'a',name:'一',kind:'private_equity'}],records:[
    {id:'h',account:'a',type:'equity_balance',at:'2026-01-01T10:00',vestedShares:'600'},
    {id:'u',account:'a',type:'equity_price',at:'2026-05-18T00:00',price:'0',currency:'USD'},
    {id:'r',account:'a',type:'equity_price',at:'2026-03-18T00:00',price:'12.5',currency:'CNY'}]};
  const b=validateBook(s);
  assert.equal(replay(b,'2026-02-01T00:00').quotes.a,undefined);
  assert.equal(replay(b,'2026-04-01T00:00').quotes.a.currency,'CNY');
  assert.equal(replay(b).quotes.a.price,'0');
  assert.equal(lastRecordedDay(b,'2026-06-01'),'2026-01-01');
  assert.equal(metrics(b,'CNY','2026-06-01').total,0);
  assert.equal(formatNumber(1.5*2.01),'3.02');
});
test('逐笔换入价格保留原值；同币种转账、换汇与还本均不计消费',()=>{
  const b=validateBook(seedLedger);
  materializeDue(b,'2026-11-30');
  const state=replay(b);
  const fx=state.events.filter(r=>r.type==='fx');
  assert.ok(fx.length>=2);
  assert.deepEqual(fx.map(r=>r.rate),b.records.filter(r=>r.type==='fx').sort((a,z)=>a.at.localeCompare(z.at)).map(r=>r.rate));
  for(const r of state.events.filter(r=>['fx','transfer','loan_payment'].includes(r.type)))assert.equal(r.expense,0);
  assert.equal(state.balances.mortgage,618000);
});
test('旧整数 4 读为 v0.4，仅版本字段变化；拒绝其他版本',()=>{
  assert.equal(FORMAT_VERSION,'0.4');
  assert.deepEqual(emptyBook(),{formatVersion:FORMAT_VERSION,accounts:[],records:[],schedules:[]});
  assert.equal(validateBook({...emptyBook(),formatVersion:4}).formatVersion,FORMAT_VERSION);
  for(const version of [1,2,3,5,0.4,'4','v0.4','0.10',undefined])
    assert.throws(()=>validateBook({...emptyBook(),formatVersion:version}));
  assert.throws(()=>parseBook('{"formatVersion":4,"accounts":[],"records":[]}'));
  const old=structuredClone(seedLedger);
  old.formatVersion=4;
  old.accounts[0].note='保留备注';
  old.hiddenTabs=['equity'];
  const converted=parseBook(JSON.stringify(old));
  assert.equal(converted.formatVersion,FORMAT_VERSION);
  assert.deepEqual({...converted,formatVersion:4},old);
});

test('拒绝无效时间、重复 ID、错币种与错误引用',()=>{
  const b=structuredClone(seedLedger), first=b.records[0];
  for(const r of [{...first,at:'2026-02-31T00:00'},{...first,account:'missing'},{...first,amount:'200x'}])
    assert.throws(()=>validateBook({...b,records:[r]}));
  assert.throws(()=>validateBook({...b,records:[first,first]}));
  const buy=b.records.find(r=>r.type==='buy');
  assert.throws(()=>validateBook({...b,records:[{...buy,cashAccount:'cmb-usd'}]}));
});

test('账户备注和隐藏页设置随 v0.4 导入导出保留，不改变账本计算',()=>{
  const book={...emptyBook(),accounts:[
    {id:'c',name:'活期',kind:'cash',currency:'CNY',note:'第一行\n第二行'},
    {id:'i',name:'理财',kind:'investment',currency:'CNY'}],
    records:[{id:'b',type:'balance',account:'c',at:'2026-12-01T09:00',amount:'100'}],hiddenTabs:['equity']};
  const parsed=parseBook(JSON.stringify(book));
  assert.equal(parsed.accounts[0].note,'第一行\n第二行');
  assert.deepEqual(parsed.hiddenTabs,['equity']);
  assert.deepEqual(replay(parsed).balances,replay({...parsed,accounts:parsed.accounts.map(({note,...a})=>a),hiddenTabs:undefined}).balances);
  assert.deepEqual(parseBook('{"formatVersion":4,"accounts":[],"records":[],"schedules":[]}').hiddenTabs,undefined);
  assert.throws(()=>validateBook({...book,accounts:[{...book.accounts[0],note:7},book.accounts[1]]}));
  assert.throws(()=>validateBook({...book,hiddenTabs:['equity','equity']}));
  assert.throws(()=>validateBook({...book,hiddenTabs:['overview']}));
});

test('逐条删除后按剩余记录重建账本，删除转账同时撤销两端金额',()=>{
  const transfer={id:'transfer-for-deletion', type:'transfer', from:'cmb', to:'icbc', at:'2026-12-01T12:00', amount:'100'};
  const book=validateBook({...seedLedger, records:[...seedLedger.records,transfer]});
  for(const record of book.records) {
    const reduced=parseBook(JSON.stringify(removeRecord(book,record.id)));
    assert.equal(reduced.records.length,book.records.length-1);
    assert.equal(replay(reduced).events.some(r=>r.id===record.id),false);
  }
  const before=replay(book,transfer.at);
  const after=replay(removeRecord(book,transfer.id),transfer.at);
  assert.equal(after.balances[transfer.from]-before.balances[transfer.from],Number(transfer.amount));
  assert.equal(before.balances[transfer.to]-after.balances[transfer.to],Number(transfer.amount));
});

test('删除一期后跨日或重新导入都不会补回，删除计划保留已入账的流水及其来源',()=>{
  const book=validateBook(seedLedger);
  materializeDue(book,'2026-11-30');
  for(const plan of book.schedules) {
    const posted=book.records.filter(r=>r.scheduleId===plan.id);
    assert.ok(posted.length);
    const edited={...book,records:book.records.map(r=>r===posted[0]?{...r,at:'2026-11-29T21:00'}:r)};
    const removed=parseBook(JSON.stringify(removeRecord(edited,posted[0].id)));
    materializeDue(removed,'2027-01-01');
    assert.ok(!removed.records.some(r=>r.scheduleId===plan.id&&r.dueOn===posted[0].dueOn));
    const withoutPlan=parseBook(JSON.stringify(removeSchedule(book,plan.id)));
    materializeDue(withoutPlan,'2027-01-01');
    assert.deepEqual(withoutPlan.records.filter(r=>r.scheduleId===plan.id),posted);
    assert.ok(!withoutPlan.schedules.some(p=>p.id===plan.id&&!p.deleted));
  }
});
