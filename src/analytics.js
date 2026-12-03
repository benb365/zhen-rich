import { replay, todayDay } from './ledger.js';

export const categoryNames = {cash:'银行活期',wealth:'银行理财',stock:'股票投资'};
export const recordNames = {salary:'工资到账',expense:'日常消费',buy:'买入 / 转入',redeem:'赎回 / 转出',payout:'分红派息',transfer:'账户转账',fx:'换汇',grant:'股份授予',vest:'股份归属',balance:'余额核对',equity_balance:'股数核对',equity_price:'股价更新',loan_balance:'贷款核对',loan_payment:'偿还贷款本金'};
export const colors = {cash:'#48817e',wealth:'#365fa7',stock:'#aa662f'};
export const categoryOf = a => a.kind === 'investment' ? (a.category === 'stock' ? 'stock' : 'wealth') : a.kind;
export const matches = (r, ids) => ['account','cashAccount','from','to'].some(k => ids.has(r[k]));
export const sumBalances = (state, accounts) => accounts.reduce((v,a) => v + (state.balances[a.id] || 0),0);
export const financial = (book,currency) => book.accounts.filter(a => a.currency === currency && (a.kind === 'cash' || a.kind === 'investment'));
export const endOf = day => day + 'T23:59';
const monthDay = date => date.toISOString().slice(0,10);

export function lastRecordedDay(book, today = todayDay()) {
  const cutoff=endOf(today);
  return book.records.reduce((latest,r) =>
    r.type!=='equity_price' && r.at<=cutoff && r.at>latest ? r.at : latest,'').slice(0,10) || today;
}

export function rangeOf(period,custom,day = todayDay()) {
  if (period === 'custom' && custom) return custom;
  const start = new Date(day+'T12:00:00Z');
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - ({month:0,half:5,year:11}[period] ?? 11));
  return {from:monthDay(start), to:day};
}
export function metrics(book,currency,day = todayDay()) {
  const accounts = financial(book,currency), ids = new Set(accounts.map(a=>a.id));
  const date = new Date(day+'T12:00:00Z');
  const month=date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear()-1);
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  const before=endOf(monthDay(date)), state=replay(book,endOf(day)), opening=replay(book,before);
  const total = sumBalances(state,accounts);
  return {total, change:opening.events.some(r=>matches(r,ids)) ? total-sumBalances(opening,accounts) : null,
    profit:state.events.reduce((n,r)=>n+(r.at>before && r.currency===currency ? r.profit : 0),0)};
}

export function formatNumber(value, digits=2) {
  const n=Number(value);
  if (!Number.isFinite(n)) return '—';
  // Formatting also runs on Android JS engines without locale data.
  const scale=10**(digits??0);
  const rounded=Math.sign(n)*Math.round(Number((Math.abs(n)*scale).toPrecision(15)))/scale;
  const raw = digits == null ? String(Number(n.toPrecision(15))) : rounded.toFixed(digits);
  const [whole,part] = raw.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (part ? '.'+part : '');
}
export function amount(value,code) {
  const prefix = ({CNY:'¥',USD:'US$',HKD:'HK$'})[code] || code+' ';
  return (Number(value) < 0 ? '−' : '') + prefix + formatNumber(Math.abs(value));
}
export function recordText(r,book) {
  const find=id=>book.accounts.find(a=>a.id===id);
  if (r.type==='equity_price') return r.currency+' '+formatNumber(r.price,null)+' / 股';
  if (['grant','vest','equity_balance'].includes(r.type)) return formatNumber(r.shares??r.vestedShares,null)+' 股';
  if (r.type==='fx') return amount(r.fromAmount,find(r.from)?.currency)+' → '+amount(r.toAmount,find(r.to)?.currency);
  return amount(r.principal??r.amount,find(r.cashAccount||r.account||r.from)?.currency);
}
export function recordAccount(r,book) {
  const find=id=>book.accounts.find(a=>a.id===id)?.name;
  return r.from ? [find(r.from),find(r.to)].join(' → ') : [find(r.account),find(r.cashAccount)].filter(Boolean).join(' · ');
}
export function seriesFor(book,accounts,range,mode,currency,excludeSalary=false) {
  const records=replay(book,endOf(range.to)).events.filter(r=>r.at>=range.from);
  const ids=new Set(accounts.map(a=>a.id));
  const series=(name,color,points)=>({name,color,points});
  const monthly=(list,field)=>{
    const groups=new Map();
    for (const r of list) {
      const month=r.at.slice(0,7), p=groups.get(month)||{value:0,ids:[],at:r.at};
      p.at=r.at; p.value+=r[field]; p.ids.push(r.id); groups.set(month,p);
    }
    return [...groups.values()];
  };
  if(mode==='invest') return ['wealth','stock'].map(kind=>{
    const selected=new Set(accounts.filter(a=>categoryOf(a)===kind).map(a=>a.id));
    const ev=records.filter(r=>selected.has(r.account) && (r.type==='payout' || (r.type==='balance' && r.hasOpening)));
    return selected.size ? series(categoryNames[kind],colors[kind],monthly(ev,'profit')) : null;
  }).filter(Boolean);
  if(mode==='flow') {
    const ev=records.filter(r=>r.currency===currency);
    return [series('收入',colors.wealth,monthly(ev.filter(r=>['salary','payout'].includes(r.type)),'income')),
      series('消费',colors.stock,monthly(ev.filter(r=>r.type==='expense' || (r.type==='balance' && r.expense!==0)),'expense'))];
  }
  let salary=0;
  const points=[];
  for (const r of records) {
    if(!matches(r,ids)) continue;
    salary+=r.salary;
    const p={at:r.at,value:sumBalances(replay(book,r.at,false),accounts)-(excludeSalary?salary:0),ids:[r.id]};
    const prev=points[points.length-1];
    if(prev?.at===r.at) { prev.value=p.value; prev.ids.push(r.id); } else points.push(p);
  }
  return [series(mode==='loan'?'剩余本金':excludeSalary?'扣除期间工资':'资产总额',colors.wealth,points)];
}
