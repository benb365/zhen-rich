import { useEffect, useImperativeHandle, useRef, useState } from '@lynx-js/react';
import { todayDay, replay, materializeDue, removeRecord, removeSchedule } from './ledger.js';
import { emptyBook, parseBook, validateBook, validDay } from './validate.js';
import { amount, recordAccount, recordNames, recordText } from './analytics.js';
import { seedLedger } from './sample.js';
import { Overview, Accounts, History, Equity, Loans } from './Pages.jsx';
import { LedgerField, LedgerForm, formTitle } from './Forms';
import { Button, Empty, Info, RecordDetail, Records } from './ui.jsx';
import { Dropdown as Choice, DropdownProvider } from './Dropdown';
import { Guide, GuideChat, guidePrompt, promptStart, promptEnd } from './Onboarding.jsx';
import { ImportLedger, ReviewBalances } from './ImportLedger.jsx';

const pages=[['overview','资产总览','总览'],['accounts','资产账户','账户'],['records','记录明细','记录'],['equity','内部股','内部股'],['loans','贷款','贷款']];
const optionalTabs=['equity','loans'];
const symbols=['◫','▤','≡','◇','⌂'];
const appName='朕的钱';
const initialImport = {tab:'paste',text:'',error:'',inputKey:0};
const settingsPullThreshold = 48;

function pullDistance(start, point) {
  const dx=(point.clientX??point.x)-(start.clientX??start.x);
  const dy=(point.clientY??point.y)-(start.clientY??start.y);
  return dy>Math.abs(dx)*1.4 ? dy : 0;
}

function SettingsPullHint({distanceRef}) {
  const [distance,setDistance]=useState(0);
  // Only the hint redraws while the finger moves. The overview contains the chart.
  useImperativeHandle(distanceRef,()=>setDistance,[]);
  const progress=distance/settingsPullThreshold;
  return <view className={'settings-pull-hint'+(distance===0?' settings-pull-retract':'')}
    user-interaction-enabled={false} accessibility-elements-hidden={true}
    style={{opacity:progress,transform:'translateY('+(-36+44*progress)+'px)'}}>
    <view className="settings-pull-badge"><text className="settings-pull-label">
      {progress>=1?'松开进入设置':'下拉进入设置'}
    </text></view>
  </view>;
}
function files(method,...args) {
  return new Promise((resolve,reject)=>{
    const module=NativeModules.LedgerFiles;
    if(!module || !module[method]) {reject(new Error('此设备未提供该文件操作，请使用导入或导出。'));return;}
    module[method](...args,raw=>{
      try {const reply=JSON.parse(raw);if(reply.ok||(reply.cancelled&&method!=='save'))resolve(reply);else reject(new Error(reply.cancelled?'已取消保存，修改尚未写入。':reply.error||'文件操作失败'));}
      catch(e){reject(e);}
    });
  });
}
function CustomRange({range,onDone}) {
  const [from,setFrom]=useState(range.from),[to,setTo]=useState(range.to),[err,setErr]=useState('');
  return <view>{[[from,setFrom,'起始日期'],[to,setTo,'结束日期']].map(([v,set,label])=><LedgerField key={label} label={label+'（YYYY-MM-DD）'} value={v} change={set} max={10}/>)}
    {!!err&&<text className="error">{err}</text>}
    <Button primary onClick={()=>{if(validDay(from)&&validDay(to)&&from<=to)onDone({from,to});else setErr('请填写有效日期，结束日期应在起始日期之后或当天。');}}>查看区间</Button></view>;
}
function TabSetting({label, visible, saving, onChange}) {
  const swipeStart=useRef(null), suppressTapUntil=useRef(0);
  function startSwipe(e) {
    swipeStart.current=e.touches?.length===1?e.touches[0]:null;
  }
  function finishSwipe(e) {
    const start=swipeStart.current, end=e.changedTouches?.[0];
    swipeStart.current=null;
    // Android reports the lifted point in touches and assigns a new identifier.
    if(saving || !start || !end)return;
    const dx=(end.clientX??end.x)-(start.clientX??start.x), dy=(end.clientY??end.y)-(start.clientY??start.y);
    if(!(Math.abs(dx)>=12 && Math.abs(dx)>Math.abs(dy)))return;
    // A touch gesture can also produce a tap on the row.
    suppressTapUntil.current=Date.now()+350;
    onChange(dx>0);
  }
  return <view className="list-row" accessibility-element accessibility-traits="button"
    accessibility-label={label+'标签，'+(visible?'已显示':'已隐藏')}
    bindtouchstart={()=>{suppressTapUntil.current=0;}}
    bindtap={saving?undefined:()=>{if(Date.now()>=suppressTapUntil.current)onChange(!visible);}}>
    <text>{label}</text>
    <view className={'tab-switch'+(visible?' tab-switch-on':'')} bindtouchstart={startSwipe}
      bindtouchend={finishSwipe} bindtouchcancel={()=>{swipeStart.current=null;}}>
      <view className="tab-switch-knob"/>
    </view>
  </view>;
}
export function App() {
  const [book,setBook]=useState(emptyBook), [ready,setReady]=useState(false),[label,setLabel]=useState('本机账本');
  const [page,setPage]=useState('overview'),[currency,setCurrency]=useState('CNY'),[initialKind,setInitialKind]=useState(''),[expanded,setExpanded]=useState('');
  const [layout,setLayout]=useState('');
  const [hasLedger,setHasLedger]=useState(false), [importDraft,setImportDraft]=useState(initialImport);
  const [opening,setOpening]=useState(true);
  const [sheets,setSheets]=useState([]), [message,setMessage]=useState(''), [saving,setSaving]=useState(false), [failedRaw,setFailedRaw]=useState(null);
  const [dropdownActive,setDropdownActive]=useState(false);
  const [settingsEntering,setSettingsEntering]=useState(false);
  const sheet=sheets[sheets.length-1];
  const currentPage=useRef(page), sheetStack=useRef(sheets), expandedRow=useRef(expanded), dismissDropdown=useRef(null);
  const lock=useRef(false), live=useRef(null), day=useRef(''), messageTimer=useRef(null);
  const overviewScroll=useRef(0), overviewPull=useRef(null), pullHint=useRef(null);
  const platform=typeof SystemInfo!=='undefined' && String(SystemInfo.platform).toLowerCase();
  const web=platform==='web', android=platform==='android';
  const [savedReference,setSavedReference]=useState('');
  const reference=web?lynx.__globalProps.ledgerReference:savedReference||lynx.__globalProps.guideReferencePath||'ledger-reference.jsonc';
  const guideFlow=ready && (!hasLedger || sheets.some(item=>item.kind==='guide'));
  const mouse=web && lynx.__globalProps.chartWheelHint===true;
  // The native host reports only the part of the rounded screen inside its content window.
  const safeArea=lynx.__globalProps.hostSafeArea || {};
  const navInsets=web ? {
    paddingLeft:'max(12px, env(safe-area-inset-left, 0px))',
    paddingRight:'max(12px, env(safe-area-inset-right, 0px))',
    paddingBottom:'calc(4px + env(safe-area-inset-bottom, 0px))',
  } : {
    paddingLeft:Math.max(12,safeArea.left || 0)+'px',
    paddingRight:Math.max(12,safeArea.right || 0)+'px',
    paddingBottom:4+(safeArea.bottom || 0)+'px',
  };
  function announce(s){clearTimeout(messageTimer.current);setMessage(s);messageTimer.current=setTimeout(()=>setMessage(''),4200);}
  function adopt(next,newLabel,exists=true) {
    live.current=exists?next:null;setHasLedger(exists);setBook(next);day.current=todayDay();setReady(true);setFailedRaw(null);
    if(newLabel)setLabel(newLabel);
    if(next.hiddenTabs?.includes(currentPage.current))selectPage('overview');
    if(expandedRow.current&&!next.accounts.some(a=>a.id===expandedRow.current))expand('');
    const all=next.accounts.map(a=>a.currency).filter(Boolean);
    setCurrency(old=>all.includes(old)?old:all[0]||'CNY');
  }
  async function exclusive(work) {
    if(lock.current)return false;
    lock.current=true;setSaving(true);
    try{return await work();}
    catch(e){announce(e.message||'无法保存，请重试。');return false;}
    finally{lock.current=false;setSaving(false);}
  }
  async function load(){
    return exclusive(async()=>{
      const r=await files('load');
      if(r.cancelled)return false;
      const raw=r.data;
      if(raw!=null)setFailedRaw(raw);
      const next=raw==null?emptyBook():parseBook(raw);
      if(materializeDue(next))await files('save',JSON.stringify(next));
      adopt(next,r.label,raw!=null);return true;
    });
  }
  async function save(next,closeOnSave=true){
    return exclusive(async()=>{
      const checked=validateBook(next);
      materializeDue(checked);
      await files('save',JSON.stringify(checked,null,2));
      adopt(checked);
      if(closeOnSave){
        if(guideFlow)selectPage('overview');
        updateSheets([]);announce('已保存到本机');
      }
      return true;
    });
  }
  useEffect(()=>{
    load().finally(()=>setOpening(false));
    const timer=setInterval(()=>{
      if(!live.current || lock.current || day.current===todayDay())return;
      exclusive(async()=>{
        const next={...live.current,records:live.current.records.slice()};
        if(materializeDue(next))await files('save',JSON.stringify(next));
        adopt(next);return true;
      });
    },30000);
    return ()=>{clearInterval(timer);clearTimeout(messageTimer.current);};
  },[]);
  function updateSheets(next) {
    cancelOverviewPull();
    setSettingsEntering(false);
    sheetStack.current=next;
    setSheets(next);
  }
  function expand(id) {
    expandedRow.current=id;
    setExpanded(id);
  }
  function selectPage(next,kind='') {
    if(next!==currentPage.current)overviewScroll.current=0;
    cancelOverviewPull();
    currentPage.current=next;
    setPage(next);setInitialKind(kind);expand('');
  }
  function go(next,kind='') {
    if(lock.current)return;
    dismissDropdown.current?.();
    if(sheetStack.current.length)updateSheets([]);
    selectPage(next,kind);
  }
  function pushSheet(contents) {
    dismissDropdown.current?.();
    updateSheets([...sheetStack.current,{page:currentPage.current,...contents}]);
  }
  function open(contents){if(!lock.current)pushSheet(contents);}
  function openSettings(fromPull){
    if(lock.current || sheetStack.current.length)return;
    pushSheet({kind:'settings'});
    if(android && fromPull===true)setSettingsEntering(true);
  }
  function cancelOverviewPull() {
    overviewPull.current=null;
    pullHint.current?.(0);
  }
  function startOverviewPull(e) {
    overviewPull.current=!mouse && overviewScroll.current<=1 && !lock.current && !sheetStack.current.length && !dropdownActive &&
      e.touches?.length===1 ? e.touches[0] : null;
  }
  function moveOverviewPull(e) {
    if(e.touches?.length!==1){cancelOverviewPull();return;}
    if(pullHint.current && overviewPull.current){
      const distance=pullDistance(overviewPull.current,e.touches[0]);
      pullHint.current(Math.min(settingsPullThreshold,Math.floor(distance)));
    }
  }
  function finishOverviewPull(e) {
    const start=overviewPull.current, end=e.changedTouches?.[0];
    cancelOverviewPull();
    if(!start || !end || e.touches?.length>1 || overviewScroll.current>1)return;
    // Android can report a different identifier on touchend.
    if(web && end.identifier!==start.identifier)return;
    if(pullDistance(start,end)>=settingsPullThreshold)openSettings(true);
  }
  function close(){
    if(lock.current || !sheetStack.current.length)return;
    dismissDropdown.current?.();
    updateSheets(sheetStack.current.slice(0,-1));
  }
  useEffect(()=>{
    const emitter=lynx.getJSModule('GlobalEventEmitter');
    function back(token,overlayOnly) {
      const overlay=dismissDropdown.current?.();
      if(!overlay&&!lock.current){
        if(sheetStack.current.length)close();
        else if(expandedRow.current)expand('');
        else if(!overlayOnly&&currentPage.current!=='overview')go('overview');
      }
      NativeModules.LedgerNavigation?.complete(token,sheetStack.current.length||expandedRow.current?2:currentPage.current==='overview'?0:1);
    }
    emitter.addListener('ledger-back',back);
    return ()=>emitter.removeListener('ledger-back',back);
  },[]);
  useEffect(()=>{
    NativeModules.LedgerNavigation?.update(dropdownActive||sheets.length||expanded?2:page==='overview'?0:1);
  },[dropdownActive,sheets.length,expanded,page]);
  function details(ids){open({kind:'details',ids});}
  function replacePrompt(next,title,source) {open({kind:'replace',next,title,source});}
  function openImport(){
    if(lock.current)return;
    setImportDraft(initialImport);
    open({kind:'import'});
  }
  function copyGuidePrompt(){
    return exclusive(async()=>{
      const r=web?await files('copyPrompt',guidePrompt(reference)):await files('copyGuidePrompt',promptStart,promptEnd);
      if(!r.cancelled){
        if(!web)setSavedReference(r.data);
        announce('提示词已复制');
      }
      return !r.cancelled;
    });
  }
  function downloadReference(){
    return exclusive(async()=>{
      const r=await files('downloadReference');
      if(!r.cancelled)announce('已请求下载参考文件');
      return !r.cancelled;
    });
  }
  async function importBook(){
    await exclusive(async()=>{
      const r=await files('open');if(r.cancelled)return false;
      const next=parseBook(r.data);pushSheet({kind:'replace',title:'核对账本',source:r.label||'所选账本文件',next});return true;
    });
  }
  async function exportBook(raw) {
    await exclusive(async()=>{const r=await files('exportFile',raw);if(!r.cancelled)announce('已导出账本');return !r.cancelled;});
  }
  async function chooseDir(){
    await exclusive(async()=>{
      const r=await files('chooseDir',JSON.stringify(book,null,2));if(r.cancelled)return false;
      const next=parseBook(r.data);
      // The file handle has changed. From here on, always keep the matching ledger on screen.
      adopt(next,r.label);updateSheets([]);
      const due={...next,records:next.records.slice()};
      if(materializeDue(due)){await files('save',JSON.stringify(due));adopt(due,r.label);}
      announce('已打开所选目录的账本');return true;
    });
  }
  const companies=book.accounts.filter(a=>a.kind==='private_equity');
  const hiddenTabs=book.hiddenTabs || [];
  function setTabVisible(id,visible) {
    if(!ready || visible===!hiddenTabs.includes(id))return;
    const next=visible?hiddenTabs.filter(tab=>tab!==id):[...hiddenTabs,id];
    const updated={...book,hiddenTabs:next};
    if(!next.length)delete updated.hiddenTabs;
    return save(updated,false);
  }
  const ccys=[...new Set(book.accounts.map(a=>a.currency).filter(Boolean))];
  if(!ccys.length)ccys.push('CNY');
  const name=pages.find(p=>p[0]===page)[1];
  const props={book,currency,open,details,go};
  const selected=sheet?.kind==='details'?replay(book).events.filter(r=>sheet.ids.includes(r.id)).reverse():[];
  const record=selected[0];
  const form=sheet&&['entry','check','account','schedule','prices','mortgage','accountNote'].includes(sheet.kind);
  const removingRecord=sheet?.kind==='removeRecord'&&book.records.find(r=>r.id===sheet.id);
  const removingPlan=sheet?.kind==='removeSchedule'&&book.schedules.find(p=>p.id===sheet.id&&!p.deleted);
  const mortgageCurrency=sheet?.kind==='mortgageMonth'&&book.accounts.find(a=>a.id===sheet.account)?.currency;
  const navigation=(mobile)=>pages.map(([id,long,short],i)=>hiddenTabs.includes(id)?null:<view key={id} className={(mobile?'mobile-nav-item ':'nav-item ')+(page===id?'nav-on':'')} bindtap={()=>go(id)}>
    <text className={mobile?'mobile-icon':'nav-icon'}>{symbols[i]}</text><text className={mobile?'mobile-caption':'nav-caption'}>{mobile?short:long}</text></view>);
  let heading='';
  if(form)heading=formTitle(sheet);
  else if(sheet?.kind==='period')heading='自定义时间区间';
  else if(sheet?.kind==='details')heading=selected.length===1?recordNames[record.type]:'数据点记录';
  else if(sheet?.kind==='replace')heading=sheet.title;
  else if(sheet?.kind==='settings')heading='设置';
  else if(sheet?.kind==='chat')heading='AI 对话示意';
  else if(sheet?.kind==='import')heading='导入账本';
  else if(sheet?.kind==='removeRecord')heading='删除记录';
  else if(sheet?.kind==='removeSchedule')heading='删除周期计划';
  else if(sheet?.kind==='mortgageMonth')heading=sheet.row.date+' 月供明细';
  return <view id="dropdown-root" flatten={false} className={'app-shell '+layout}
    capture-bindtouchstart={page==='overview'?e=>{if(e.touches?.length!==1)cancelOverviewPull();}:undefined}
    bindlayoutchange={e=>{const width=e.detail.width;setLayout(width>=900?'roomy desktop':width>=620?'roomy':'');}}><DropdownProvider dismissRef={dismissDropdown} onActiveChange={setDropdownActive}>
    {opening&&!ready?<view className="content"><text className="muted">正在打开本机账本…</text></view>:guideFlow?<Guide fromSettings={hasLedger} onBack={close} onAI={()=>open({kind:'chat'})}
      onImport={openImport} onManual={()=>open({kind:'account',type:'cash'})} onSample={()=>replacePrompt(seedLedger,'载入示例账本')}
      brandImage={web?'./icons/touch-icon.png':lynx.__globalProps.guideBrandImage}/>:<>
    <view className="sidebar">
      <scroll-view className="sidebar-scroll" scroll-orientation="vertical">
        <view>
          <view className="brand">{web&&<image className="brand-icon" src="./icons/touch-icon.png"/>}<text className="brand-name">{appName}</text></view>
          <text className="nav-group">资产管理</text>{navigation(false)}
        </view>
      </scroll-view>
      <view id="sidebar-settings-trigger" className="nav-item" accessibility-element accessibility-traits="button" accessibility-label="设置" bindtap={openSettings}>
        <text className="nav-icon">⚙︎</text><text className="nav-caption">设置</text>
      </view>
    </view>
    <view className="work">
      <scroll-view key={page} id={page==='overview'?'overview-scroll':undefined} className="main-scroll" scroll-orientation="vertical"
        bindscroll={page==='overview'?e=>{overviewScroll.current=e.detail.scrollTop;if(overviewScroll.current>1&&overviewPull.current)cancelOverviewPull();}:undefined}
        bindtouchstart={page==='overview'?startOverviewPull:undefined} bindtouchmove={page==='overview'?moveOverviewPull:undefined}
        bindtouchend={page==='overview'?finishOverviewPull:undefined} bindtouchcancel={page==='overview'?cancelOverviewPull:undefined}>
        <view className="content">
        <view className="pagehead"><view><text className="h1">{name}</text>
          <text className="muted">{page==='overview'?'截至 '+todayDay():page==='loans'?'独立记录剩余本金与年利率':page==='records'?'按发生时间倒序排列':''}</text></view>
          {ready&&<view className="actions">{page!=='equity'&&<Choice label="币种" items={ccys.map(c=>[c,c])} value={currency} onChange={v=>{if(v!==currency){expand('');setCurrency(v);}}}/>}
            {page==='overview'&&<><Button onClick={()=>open({kind:'check'})}>核对余额</Button><Button primary onClick={()=>open({kind:'entry',type:'salary'})}>＋ 记一笔</Button></>}
            {page==='accounts'&&<><Button onClick={()=>open({kind:'account',type:'cash'})}>新建账户</Button><Button primary onClick={()=>open({kind:'check'})}>核对余额</Button></>}
            {page==='records'&&<Button primary onClick={()=>open({kind:'entry',type:'salary'})}>＋ 记一笔</Button>}
            {page==='equity'&&<><Button primary disabled={!companies.length} onClick={()=>open({kind:'entry',type:'vest',account:expanded||(companies.length===1?companies[0].id:'')})}>记归属</Button>
              <Button onClick={()=>open({kind:'account',type:'private_equity'})}>新增公司</Button><Button disabled={!companies.length} onClick={()=>open({kind:'prices'})}>更新股价</Button></>}
            {page==='loans'&&<><Button primary onClick={()=>open({kind:'mortgage'})}>新增住房贷款</Button><Button onClick={()=>open({kind:'account',type:'loan'})}>新增普通贷款</Button></>}</view>}</view>
        {!ready?<view className="card"><text className="h2">{saving?'正在打开本机账本':'账本尚未打开'}</text>
          {!saving&&<view className="actions"><Button onClick={load}>重试</Button>{failedRaw!=null&&<Button onClick={()=>exportBook(failedRaw)}>导出原文件</Button>}</view>}</view>:<>
          {page==='overview'?<Overview {...props}/>:page==='accounts'?<Accounts key={initialKind+currency} {...props} initialKind={initialKind} expanded={expanded} setExpanded={expand}/>:page==='records'?<History {...props}/>:page==='equity'?<Equity {...props} expanded={expanded} setExpanded={expand}/>:<Loans {...props}/>}
        </>}
      </view></scroll-view>
      {android&&page==='overview'&&!sheet&&<SettingsPullHint distanceRef={pullHint}/>}
      <view className="mobile-nav" style={navInsets}>{navigation(true)}</view>
    </view>
    </>}
    {sheet&&sheet.kind!=='guide'&&<view className="overlay"><view className="backdrop" bindtap={close}/><view className={'sheet'+(guideFlow?' guide-sheet':'')+(settingsEntering?' settings-pull-enter':'')}><view className="sheet-head">
      <view className={'sheet-back'+(saving?' disabled':'')} accessibility-element accessibility-traits="button"
        accessibility-label="返回" bindtap={saving?undefined:close}><view className="back-chevron"/><text className="sheet-back-label">返回</text></view>
      <text className="h2 sheet-title" text-maxline="2">{heading}</text>
    </view>
      <scroll-view key={sheet.kind} className="sheet-scroll" scroll-orientation="vertical"><view className={'sheet-body'+(guideFlow?' guide-sheet-body':'')}>
      {sheet.kind==='chat'&&<GuideChat reference={reference} onCopy={copyGuidePrompt} onDownloadReference={web?downloadReference:undefined}/>}
      {sheet.kind==='import'&&<ImportLedger draft={importDraft} change={setImportDraft} onFile={importBook}
        onReview={(next,source)=>replacePrompt(next,'核对账本',source)} web={web} busy={saving}/>}
      {form&&<LedgerForm key={[sheet.kind,sheet.account,sheet.type,sheet.id].join('/')} request={sheet} book={book} currency={currency} onSave={save} onClose={close}/>}
      {sheet.kind==='settings'&&<>
        {ready&&<Button onClick={()=>open({kind:'guide'})}>建账引导</Button>}
        <text className="h3">账本管理</text>
        <Info name="当前账本" value={label}/>
        {ready&&<Info name="数据" value={book.accounts.length+' 个项目 · '+book.records.length+' 条记录'}/>}
        <view className="actions">
          {web&&<Button disabled={saving} onClick={chooseDir}>选择存储目录</Button>}
          {ready?<><Button disabled={saving} onClick={openImport}>导入账本</Button>
            <Button disabled={saving} onClick={()=>exportBook(JSON.stringify(book,null,2))}>导出当前副本</Button>
            <Button disabled={saving} onClick={()=>replacePrompt(emptyBook(),'新建空白账本')}>新建空白账本</Button>
            <Button disabled={saving} onClick={()=>replacePrompt(seedLedger,'载入示例账本')}>载入示例账本</Button></>:
            <><Button disabled={saving} onClick={load}>重试</Button>
              {failedRaw!=null&&<Button disabled={saving} onClick={()=>exportBook(failedRaw)}>导出原文件</Button>}</>}
        </view>
        <text className="h3 settings-tabs-title">导航标签</text>
        {pages.filter(([id])=>optionalTabs.includes(id)).map(([id,,label])=>
          <TabSetting key={id} label={label} visible={!hiddenTabs.includes(id)} saving={saving||!ready} onChange={visible=>setTabVisible(id,visible)}/>)}
      </>}
      {sheet.kind==='period'&&<CustomRange range={sheet.range} onDone={v=>{sheet.onDone(v);close();}}/>}
      {sheet.kind==='details'&&(selected.length===1?<RecordDetail book={book} record={record} onEdit={()=>open({id:record.id,account:record.account,type:record.type,kind:record.type==='equity_price'?'prices':['balance','equity_balance','loan_balance'].includes(record.type)?'check':'entry'})} onDelete={()=>open({kind:'removeRecord',id:record.id})}/>:<Records book={book} list={selected} showDetails={details}/>)}
      {removingRecord&&<view><Info name={recordNames[removingRecord.type]} value={recordText(removingRecord,book)}/>
        <Info name={recordAccount(removingRecord,book)} value={removingRecord.at.replace('T',' ')}/>
        <text className="body-text">{removingRecord.scheduleId?'删除后重新计算账本，并跳过计划中的这一期。':'删除后将按剩余记录重新计算账本。'}</text>
        <view className="actions"><Button onClick={close}>取消</Button><Button danger disabled={saving} onClick={()=>save(removeRecord(book,removingRecord.id))}>确认删除记录</Button></view></view>}
      {removingPlan&&<view><Info name="项目" value={book.accounts.find(a=>a.id===removingPlan.account)?.name}/>
        <Info name="计划区间" value={removingPlan.startDate+' 至 '+removingPlan.endDate}/>
        <text className="body-text">删除后停止生成新流水，已生成的记录继续保留。</text>
        <view className="actions"><Button onClick={close}>取消</Button><Button danger disabled={saving} onClick={()=>save(removeSchedule(book,removingPlan.id))}>确认删除计划</Button></view></view>}
      {sheet.kind==='mortgageMonth'&&<view>{[['预计月供','payment'],['其中本金','principal'],['其中利息','interest'],['期末剩余本金','balance']].map(([name,k])=><Info key={k} name={name} value={amount(sheet.row[k],mortgageCurrency)}/>)}</view>}
      {sheet.kind==='replace'&&<view>{sheet.source&&<Info name="来源" value={sheet.source}/>}
        <text className="body-text">{hasLedger?'确认后将替换本机当前账本。如需保留当前记录，请先导出副本。':'请核对账本数据，确认后保存到本机。'}</text>
        <Info name="账本内容" value={sheet.next.accounts.length+' 个项目 · '+sheet.next.records.length+' 条记录'}/>
        <ReviewBalances book={sheet.next}/>
        <view className="actions"><Button onClick={close}>取消</Button><Button primary disabled={saving} onClick={()=>save(sheet.next)}>确认使用</Button></view></view>}
      </view></scroll-view>
      {sheet.kind==='chat'&&<view className="guide-sheet-footer"><Button primary onClick={openImport}>去粘贴 JSON</Button></view>}
    </view></view>}
    {!!message&&<view className="toast" bindtap={()=>setMessage('')}><text className="white">{message}</text></view>}
  </DropdownProvider></view>;
}
