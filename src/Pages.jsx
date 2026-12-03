import { useState } from '@lynx-js/react';
import { replay, scheduleDates, todayDay } from './ledger.js';
import { categoryNames, categoryOf, colors, financial, amount, endOf, formatNumber, lastRecordedDay, matches, metrics, rangeOf, recordNames, seriesFor, sumBalances } from './analytics.js';
import { Button,Card,Empty,Info,Records } from './ui.jsx';
import { Dropdown as Choice } from './Dropdown';
import { Trend } from './Trend';
import { mortgageForecast } from './mortgage.js';

const items = entries=>Object.entries(entries);
const options = (label,values)=>[['',label],...Array.from(new Set(values.filter(Boolean))).map(v=>[v,v])];
const grouped = [['','全部类别'],...items(categoryNames)];
const periods = [['month','近一月'],['half','近半年'],['year','近一年'],['custom','自定义']];
const current = book => replay(book,endOf(todayDay()));
function useRange(open,book) {
  const [period,setPeriod]=useState('year'),[custom,setCustom]=useState(null);
  const range=rangeOf(period,custom,lastRecordedDay(book));
  const control=<Choice label="时间范围" items={periods} value={period} onChange={v=>{if(v==='custom')open({kind:'period',range,onDone:value=>{setCustom(value);setPeriod(v);}});else setPeriod(v);}}/>;
  return [range,control];
}
function Segments({items,value,onChange}) {
  return <view className="segments">{items.map(([key,name])=><view className={'seg '+(key===value?'active':'')} key={key} bindtap={()=>onChange(key)}><text className={key===value?'selected small':'muted small'}>{name}</text></view>)}</view>;
}
function Metric({title,value,code,note,direction=false}) {
  const sign=direction && value ? value>0?'rise':'fall':'';
  return <view className={direction?'metric':'metric total'}><view className="inline"><text className="k-title">{title}</text>
    {sign?<text className={sign}>{value>0?'↑':'↓'}</text>:!direction?<text className="currency-tag">{code}</text>:null}</view>
    <text className={'k-value '+(!direction?'large ':'')+sign}>{value==null?'—':amount(direction?Math.abs(value):value,code)}</text><text className="k-note">{note}</text></view>;
}
function ProjectActions({account,open,children}) {
  return <view>
    <view className="options">{children}<Button small onClick={()=>open({kind:'accountNote',account:account.id})}>{account.note?'修改备注':'添加备注'}</Button></view>
    {!!account.note&&<text className="project-note-text">{account.note}</text>}
  </view>;
}

export function Overview({book,currency,open,details,go}) {
  const [mode,setMode]=useState('asset'),[kind,setKind]=useState(''),[bank,setBank]=useState(''),[exSalary,setExSalary]=useState(false);
  const [range,periodControl]=useRange(open,book);
  const accounts=financial(book,currency), group=accounts.filter(a=>(!kind||categoryOf(a)===kind)&&(!bank||a.institution===bank));
  const state=current(book), m=metrics(book,currency), series=seriesFor(book,group,range,mode,currency,exSalary);
  return <view><view className="hero">
    <Metric title="当前资产总额" value={m.total} code={currency} note="当前币种的活期余额、理财和证券账户市值之和"/>
    <Metric title="近一年资产变化" value={m.change} code={currency} direction note={m.change==null?'缺少一年前的资产记录':'当前资产总额减去一年前的资产总额，含工资'}/>
    <Metric title="近一年投资盈亏" value={m.profit} code={currency} direction note="理财和股票的盈亏，含单独到账的理财派息"/></view>
    <view className="dashboard"><view className="wide-card"><Card title="趋势分析" aside={periodControl}>
      <Segments items={[[ 'asset','资产变化'],['invest','投资盈亏'],['flow','收支情况']]} value={mode} onChange={setMode}/>
      {mode!=='flow'&&<view className="options"><Choice label="类别" items={grouped} value={kind} onChange={setKind}/><Choice label="机构" items={options('全部机构',accounts.map(a=>a.institution))} value={bank} onChange={setBank}/>
        {mode==='asset'&&<Button small onClick={()=>setExSalary(!exSalary)}>{exSalary?'已扣除工资':'含工资'}</Button>}</view>}
      <Trend key={[range.from,range.to,mode,kind,bank,currency,exSalary].join('/')} series={series} range={range} onPoint={details}/>
    </Card></view><view className="narrow-card"><Card title="资产分布" aside={<text className="small muted">{currency}</text>}>
      <Allocation accounts={accounts} state={state} currency={currency} go={go}/>

    </Card></view></view></view>;
}
function Allocation({accounts,state,currency,go}) {
  const rows=items(categoryNames).map(([key,label])=>({key,label,value:sumBalances(state,accounts.filter(a=>categoryOf(a)===key))}));
  const total=rows.reduce((n,r)=>n+Math.max(r.value,0),0), stops=[];
  let pos=0;
  for(const r of rows) {
    if(r.value<=0)continue;
    const start=pos; pos+=360*r.value/total;
    stops.push(colors[r.key]+' '+start+'deg',colors[r.key]+' '+pos+'deg');
  }
  return <view className="distribution"><view className="ring" style={stops.length?{backgroundImage:'conic-gradient('+stops.join(',')+')'}:{}}>
    <view className="ring-core"><text className="h2">{rows.filter(r=>r.value>0).length}</text><text className="small muted">资产类别</text></view></view>
    <view className="allocation-list">{rows.map(r=><view key={r.key} className="allocation" bindtap={()=>go('accounts',r.key)}>
      <view className="legend-item"><view className="dot" style={{backgroundColor:colors[r.key]}}/><text className="label">{r.label}</text></view>
      <text className="small muted">{amount(r.value,currency)+'　'+(total?Math.round(100*r.value/total):0)+'%'}</text></view>)}</view></view>;
}
export function Accounts({book,currency,open,initialKind,details,expanded,setExpanded}) {
  const [kind,setKind]=useState(initialKind||''),[bank,setBank]=useState(''),[product,setProduct]=useState('');
  const accounts=financial(book,currency),state=current(book), list=accounts.filter(a=>(!kind||categoryOf(a)===kind)&&(!bank||a.institution===bank)&&(!product||a.category===product));
  return <Card title="账户明细" aside={<text className="small muted">{list.length+' 个账户 · '+amount(sumBalances(state,list),currency)}</text>}>
    <view className="options"><Choice items={grouped} value={kind} onChange={v=>{if(v!==kind){setExpanded('');setKind(v);setProduct('');}}}/><Choice items={options('全部机构',accounts.map(a=>a.institution))} value={bank} onChange={v=>{if(v!==bank){setExpanded('');setBank(v);}}}/>
      {kind==='wealth'&&<Choice items={options('全部理财种类',accounts.filter(a=>categoryOf(a)==='wealth').map(a=>a.category))} value={product} onChange={v=>{if(v!==product){setExpanded('');setProduct(v);}}}/>}</view>
    {list.length===0&&<Empty>从「新建账户」开始记录，或调整筛选条件。</Empty>}
    {list.map(a=><view key={a.id}><view className="list-row" bindtap={()=>setExpanded(expanded===a.id?'':a.id)}>
      <view className="row-copy"><text className="label">{a.name}</text><text className="small muted">{[categoryNames[categoryOf(a)],a.institution].filter(Boolean).join(' · ')}</text></view><text className="row-value">{amount(state.balances[a.id],currency)}　⌄</text></view>
      {expanded===a.id&&<view className="inset"><ProjectActions account={a} open={open}><Button small onClick={()=>open({kind:'check',account:a.id})}>核对此账户</Button></ProjectActions><Records list={state.events.filter(r=>matches(r,new Set([a.id]))).reverse()} book={book} showDetails={details}/></view>}</view>)}
  </Card>;
}
export function History({book,currency,details}) {
  const [filter,setFilter]=useState('');const ids=new Set(financial(book,currency).map(a=>a.id));
  const list=replay(book).events.filter(r=>matches(r,ids)&&(!filter||(filter==='status'?r.type==='balance':filter==='flow'?r.type!=='balance':r.type===filter))).reverse();
  return <Card title="账本记录" aside={<text className="small muted">{list.length} 条</text>}>
    <Choice value={filter} items={[[ '','全部记录'],['status','状态核对'],['flow','全部流水'],...['salary','expense','buy','redeem','payout','transfer','fx'].map(k=>[k,recordNames[k]])]} onChange={setFilter}/>
    <Records list={list} book={book} showDetails={details}/></Card>;
}
function Plans({book,account,open}) {
  const plans=book.schedules.filter(p=>p.account===account.id&&!p.deleted);
  return <view className="subsection"><view className="card-head"><text className="h3">周期计划</text><Button small onClick={()=>open({kind:'schedule',type:account.kind==='loan'?'loan_payment':'vest',account:account.id})}>新增计划</Button></view>
    {!plans.length&&<Empty>还没有周期计划</Empty>}
    {plans.map(p=>{const next=scheduleDates(p).find(d=>d>todayDay()), count=book.records.filter(r=>r.scheduleId===p.id).length;
      return <view className="plan" key={p.id}><text className="label">每 {p.intervalMonths} 个月{p.type==='vest'?'归属 '+p.amount+' 股':'还本金 '+amount(p.amount,account.currency)}</text>
        <text className="muted small">{p.startDate+' 至 '+p.endDate+' · 首期 '+p.firstDue}</text><text className="muted small">{(next?'下期 '+next:'已到末期')+' · 已生成 '+count+' 条记录'}</text>
        <view className="actions"><Button small danger onClick={()=>open({kind:'removeSchedule',id:p.id})}>删除计划</Button></view></view>;})}</view>;
}
export function Equity({book,open,details,expanded,setExpanded}) {
  const companies=book.accounts.filter(a=>a.kind==='private_equity'),state=current(book);
  return <Card title="公司持股" aside={<text className="small muted">{companies.length} 家公司</text>}>
    {!companies.length&&<Empty>点击「新增公司」记录第一家公司的持股</Empty>}
    {companies.map(a=>{const q=state.quotes[a.id], balance=state.balances[a.id], isOpen=expanded===a.id;
      return <view key={a.id}><view className="equity-row" bindtap={()=>setExpanded(isOpen?'':a.id)}>
        <view className="equity-cell"><text className="small muted">公司</text><text className="label">{a.name}　{isOpen?'⌃':'⌄'}</text></view>
        <view className="equity-cell"><text className="small muted">已归属股数</text><text className="row-value">{formatNumber(balance,null)} 股</text></view>
        <view className="equity-cell"><text className="small muted">当前股价</text><text className="row-value">{q?q.currency+' '+formatNumber(q.price,null):''}</text></view>
        <view className="equity-cell"><text className="small muted">持股价值</text><text className="row-value">{q?q.currency+' '+formatNumber(Number((balance*Number(q.price)).toPrecision(15))):''}</text></view>
      </view>
      {isOpen&&<view className="inset"><ProjectActions account={a} open={open}><Button small onClick={()=>open({kind:'entry',type:'payout',account:a.id})}>记分红</Button><Button small onClick={()=>open({kind:'check',account:a.id})}>核对已归属股数</Button></ProjectActions>
        <Plans book={book} account={a} open={open}/><text className="h3">公司记录</text>
        <Records book={book} list={replay(book).events.filter(r=>r.account===a.id).reverse()} showDetails={details}/></view>}</view>;})}</Card>;
}
export function Loans({book,currency,open,details}) {
  const loans=book.accounts.filter(a=>a.kind==='loan'&&a.currency===currency),[id,setId]=useState(''),[range,picker]=useRange(open,book);
  const a=loans.find(a=>a.id===id)||loans[0], state=replay(book,endOf(range.to));
  if(!a)return <Card title="贷款项目"><Empty>当前币种还没有贷款，请选择新增住房贷款或新增普通贷款。</Empty></Card>;
  const list=state.events.filter(r=>r.account===a.id && r.at>=range.from).reverse();
  const terms=a.mortgage;
  const checks=terms ? current(book).events.filter(r=>r.account===a.id && r.type==='loan_balance') : [];
  const latestCheck=checks[checks.length-1];
  let rows=[], forecastError='';
  if(terms) {
    try { rows=mortgageForecast(book,a); }
    catch(error) { forecastError=error instanceof Error ? error.message : '暂时无法计算月供。'; }
  }
  const forecastRange=rows.length ? {from:rows[0].date,to:rows[rows.length-1].date} : null;
  const forecastSeries=[{name:'预计月供（'+currency+'）',color:colors.wealth,
    points:rows.map(row=>({at:row.date,value:row.payment,ids:[row.date]}))}];
  const showMonth=date=>{
    const row=rows.find(row=>row.date===date);
    if(row)open({kind:'mortgageMonth',account:a.id,row});
  };
  return <view><Card title={a.name} aside={!terms && picker}>
    <ProjectActions account={a} open={open}><Choice label="贷款" items={loans.map(a=>[a.id,a.name])} value={a.id} onChange={setId}/>
      <Button small onClick={()=>open({kind:'check',account:a.id})}>核对贷款</Button>
      <Button small onClick={()=>open({kind:'entry',type:'loan_payment',account:a.id})}>记还本</Button>
      <Button small onClick={()=>open({kind:'mortgage',account:a.id})}>{terms?'修改住房贷款条款':'补录住房贷款条款'}</Button></ProjectActions>
    {terms?<view>
      <Info name="最近核对本金" value={latestCheck?amount(latestCheck.principal,currency):'暂无核对'}/>
      {latestCheck&&<Info name={'核对利率 · '+latestCheck.at.slice(0,10)} value={formatNumber(latestCheck.annualRatePct,null)+'%'}/>}
      <Info name="预测起始本金" value={amount(terms.principal,currency)}/>
      <Info name="预测起始年利率" value={formatNumber(terms.annualRatePct,null)+'%'}/>
      <Info name="预测首期还款日" value={terms.firstDue}/>
      <Info name="预测期限" value={terms.termMonths+' 个月 · '+(terms.method==='equal_principal'?'等额本金':'等额本息')}/>
    </view>:<view>
      <Info name="剩余本金" value={state.balances[a.id] == null?'—':amount(state.balances[a.id],currency)}/>
      <Info name="年利率" value={state.rates[a.id] == null?'—':formatNumber(state.rates[a.id],null)+'%'}/>
      <Trend key={[a.id,range.from,range.to].join('/')} range={range} series={seriesFor(book,[a],range,'loan',currency)} onPoint={details}/>
    </view>}
    </Card>
    {terms&&<Card title="月供预测" aside={rows.length>0&&<Choice label="选择还款月份" items={rows.map(row=>[row.date,row.date.slice(0,7)])} onChange={showMonth}/>}>
      {forecastRange?<Trend key={[a.id,forecastRange.from,forecastRange.to].join('/')} range={forecastRange} series={forecastSeries} onPoint={ids=>showMonth(ids[0])}/>:<Empty>{forecastError?forecastError+' 请检查住房贷款条款或核对记录。':'暂无月供预测。'}</Empty>}
    </Card>}
    {!terms&&<Card><Plans book={book} account={a} open={open}/></Card>}
    <Card title="贷款记录" aside={terms&&picker}><Records list={list} book={book} showDetails={details}/></Card></view>;
}
