import { useState } from '@lynx-js/react';
import { amount, recordAccount, recordNames, recordText } from './analytics.js';

export function Button({children,onClick,primary=false,disabled=false,small=false,danger=false}) {
  return <view accessibility-element accessibility-traits="button" className={'btn '+(primary?'btn-main ':'')+(small?'btn-small ':'')+(disabled?'disabled':'')} bindtap={disabled?undefined:onClick}><text className={'btn-label '+(danger?'danger-text':primary?'white':'')}>{children}</text></view>;
}
export function Card({title,aside,children}) {
  return <view className="card">{(title||aside)&&<view className="card-head"><text className="h2">{title}</text>{aside}</view>}{children}</view>;
}
export function Empty({children}) { return <text className="empty">{children}</text>; }
export function Records({list,book,showDetails}) {
  const [limit,setLimit]=useState(50);
  if(!list.length)return <Empty>还没有符合条件的记录</Empty>;
  return <view>{list.slice(0,limit).map(r=><view className="list-row" key={r.id} bindtap={()=>showDetails([r.id])}>
    <view className="row-copy"><text className="label">{recordNames[r.type]}</text><text className="small muted">{r.at.replace('T',' ')}　{recordAccount(r,book)}</text></view>
    <text className="row-value">{recordText(r,book)}</text></view>)}
    {list.length>limit&&<Button small onClick={()=>setLimit(limit+50)}>查看更多记录</Button>}</view>;
}
export function Info({name,value}) {return <view className="list-row"><text className="muted">{name}</text><text className="row-value">{value}</text></view>;}
export function RecordDetail({record:r,book,onEdit,onDelete}) {
  const event=r, fx=r.type==='fx';
  return <view><Info name="发生时间" value={r.at.replace('T',' ')}/><Info name="关联项目" value={recordAccount(r,book)}/>
    <Info name={r.type==='equity_price'?'每股报价':'记录值'} value={recordText(r,book)}/>
    {fx&&<Info name="本笔换入价" value={r.rate+' '+book.accounts.find(a=>a.id===r.from)?.currency+' / '+book.accounts.find(a=>a.id===r.to)?.currency}/>}
    {r.type==='loan_balance'&&<Info name="贷款年利率" value={r.annualRatePct+'%'}/>}
    {event.income!==0&&<Info name="计入收入" value={amount(event.income,event.currency)}/>}
    {event.expense!==0&&<Info name="计入消费" value={amount(event.expense,event.currency)}/>}
    {event.profit!==0&&<Info name="计入投资盈亏" value={amount(event.profit,event.currency)}/>}
    {r.scheduleId&&<Info name="计划到期日" value={r.dueOn}/>}
    {r.note&&<Info name="备注" value={r.note}/>}
    <view className="actions"><Button primary onClick={onEdit}>修改记录</Button><Button danger onClick={onDelete}>删除记录</Button></view></view>;
}
