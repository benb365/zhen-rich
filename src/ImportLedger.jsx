import { useMemo } from '@lynx-js/react';
import { amount, endOf, formatNumber } from './analytics.js';
import { materializeDue, replay, todayDay } from './ledger.js';
import { Button } from './ui.jsx';
import { parseBook } from './validate.js';
import { guideExample } from './Onboarding.jsx';

export function ReviewBalances({book}) {
  const day=todayDay();
  const {state,due}=useMemo(()=>{
    // Saving adds due entries. Preview them on a copy so cancelling leaves the input intact.
    const preview={...book,records:book.records.slice()};
    const due=materializeDue(preview,day);
    return {state:replay(preview,endOf(day),false),due};
  },[book,day]);
  if(!book.accounts.length)return null;
  return <view>
    <text className="h3 review-date">截至 {day} 的账户数据</text>
    {due>0&&<text className="small muted">已计入保存时将补记的 {due} 条到期流水。</text>}
    {book.accounts.map(account=>{
      const balance=state.balances[account.id];
      let value;
      if(account.kind==='private_equity')value='已归属 '+formatNumber(balance,null)+' 股';
      else if(account.kind==='loan')value=state.seen.has(account.id)?'剩余本金 '+amount(balance,account.currency):'本金待核对';
      else value=amount(balance,account.currency);
      return <view key={account.id} className="list-row">
        <view className="row-copy"><text className="muted">{account.name}</text></view><text className="row-value">{value}</text>
      </view>;
    })}
  </view>;
}

export function ImportLedger({draft, change, onFile, onReview, web, busy}) {
  function check() {
    try {
      onReview(parseBook(draft.text),'粘贴的 JSON');
    } catch (error) {
      change({...draft, error:error.message});
    }
  }
  const paste=draft.tab==='paste';
  return <view>
    <text className="h2">{paste?'粘贴账本 JSON':'选择已有账本'}</text>
    <text className="body-text">{paste?'复制 AI 回复里的完整 JSON，粘贴到下面，核对后即可使用。':'选择设备上保存的账本 JSON 文件。'}</text>
    <view className="segments">{[['paste','粘贴 JSON'],['file','选择文件']].map(([tab,label])=>
      <view key={tab} accessibility-element accessibility-traits="button" className={'seg '+(draft.tab===tab?'active':'')}
        bindtap={()=>change({...draft,tab,error:''})}><text className={draft.tab===tab?'selected':''}>{label}</text></view>)}</view>
    {paste?<view className="import-fields">
      <text className="lf-label">账本 JSON</text>
      <textarea key={draft.inputKey} accessibility-label="账本 JSON" className="lf-input import-json-input" maxlength={2147483647}
        {...(web?{value:draft.text}:{'default-value':draft.text})}
        placeholder="在这里粘贴完整 JSON" bindinput={e=>change({...draft,text:e.detail.value,error:''})}/>
      {!!draft.error&&<text className="error">{draft.error}</text>}
      <Button primary disabled={busy||!draft.text.trim()} onClick={check}>核对账本</Button>
      <Button small disabled={busy} onClick={()=>change({...draft,text:JSON.stringify(guideExample,null,2),error:'',inputKey:draft.inputKey+1})}>试填示例 JSON</Button>
    </view>:<view className="import-fields"><Button primary disabled={busy} onClick={onFile}>选择账本文件</Button>
      <Button small disabled={busy} onClick={()=>onReview(guideExample,'示例账本中的三项期初资产')}>用示例文件预览核对</Button></view>}
  </view>;
}
