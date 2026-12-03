import { useMemo, useRef, useState } from '@lynx-js/react'
import { removeSchedule, replay, todayDay } from './ledger.js'
import { validateMortgage } from './mortgage.js'
import { validDay } from './validate.js'
import { Dropdown } from './Dropdown'
import './forms.css'

type Fields = Record<string, string>
type Mortgage = { principal: string; annualRatePct: string; firstDue: string; termMonths: number; method: 'equal_payment' | 'equal_principal' }
type Account = { id: string; kind: string; name: string; currency?: string; institution?: string; category?: string; mortgage?: Mortgage; note?: string }
type Row = { id: string; type: string; at: string } & Fields
type Plan = { id: string; type: string; account: string; startDate: string; endDate: string; firstDue: string; intervalMonths: number; amount: string; deleted?: boolean }
type Book = { formatVersion: string; accounts: Account[]; records: Row[]; schedules?: Plan[] }
type Request = { kind: 'entry' | 'check' | 'account' | 'accountNote' | 'schedule' | 'prices' | 'mortgage'; type?: string; account?: string; id?: string; page?: string }
type Props = { request: Request; book: Book; currency: string; onSave: (next: Book) => Promise<boolean>; onClose: () => void }
type FormProps = Props & { original?: Row }
type Option = { id: string; name: string; currency?: string }

const transactions = [
  ['salary', '工资'], ['expense', '消费'], ['buy', '买入 / 转入证券'],
  ['redeem', '赎回 / 转出证券'], ['transfer', '同币种转账'], ['fx', '换汇'],
  ['payout', '分红派息'], ['grant', '授予内部股'], ['vest', '内部股归属'], ['loan_payment', '偿还贷款本金'],
].map(([id, name]) => ({ id, name }))
const kinds = [
  ['cash', '活期'], ['investment', '银行理财'], ['stock', '单币种证券'],
  ['private_equity', '内部股'], ['loan', '贷款'],
].map(([id, name]) => ({ id, name }))

export function formTitle(r: Request) {
  if (r.kind === 'mortgage') return r.account ? '住房贷款条款' : '新增住房贷款'
  if (r.kind === 'schedule') return r.type === 'loan_payment' || r.page === 'loans' ? '新增还款计划' : '新增归属计划'
  if (r.kind === 'account') return r.page === 'equity' ? '新增公司' : r.page === 'loans' ? '新增贷款' : '新增资产项目'
  if (r.kind === 'accountNote') return '项目备注'
  if (r.kind === 'prices' || r.type === 'equity_price') return r.id ? '修改股价记录' : '更新股价'
  if (r.kind === 'check' || ['balance', 'equity_balance', 'loan_balance'].includes(r.type || '')) return r.id ? '修改核对记录' : '核对当前状态'
  if (r.id) return '修改记录'
  if (r.page === 'equity' && r.type === 'vest') return '记归属'
  if (r.page === 'equity' && r.type === 'payout') return '记分红'
  if (r.page === 'loans' && r.type === 'loan_payment') return '记还本'
  return '记录一笔变化'
}

function uid(prefix = 'r') {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
}
function now() {
  const d = new Date()
  return todayDay() + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}
function day(raw: string) {
  const value = raw.trim()
  if (validDay(value)) return value
  throw Error('请输入有效日期，格式为 YYYY-MM-DD。')
}
function time(raw: string) {
  const value = raw.trim().replace(' ', 'T') || now()
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw Error('请输入有效时间，格式为 YYYY-MM-DD HH:mm。')
  day(value.slice(0, 10))
  return value
}
function decimal(raw: string, label: string, positive = false) {
  const value = (raw || '').trim().replace(/^\./, '0.')
  if (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(Number(value)) || (positive && Number(value) <= 0)) {
    throw Error(label + (positive ? '须为大于零的数字。' : '须为零或正数。'))
  }
  return value.replace(/^0+(?=\d)/, '')
}
function currencyCode(raw: string, label: string) {
  const code = (raw || '').trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(code)) throw Error(label + '须为三位英文字母，如 CNY 或 USD。')
  return code
}
function withRecords(book: Book, records: Row[], original?: Row): Book {
  return { ...book, records: original ? book.records.map(r => r.id === original.id ? records[0] : r) : [...book.records, ...records] }
}
function record(type: string, at: string, fields: Fields, note = '', original?: Row): Row {
  const r = { ...original, id: original?.id || uid(), type, at, ...fields } as Row
  if (note.trim()) r.note = note.trim()
  else delete r.note
  return r
}

export function LedgerField({label, value = '', change, placeholder = '', numeric = false, max = 300}: {
  label: string; value?: string; change: (s: string) => void; placeholder?: string; numeric?: boolean; max?: number
}) {
  // Web Elements uses value and a decimal keyboard for number. Android uses default-value and digit.
  const web = String(SystemInfo.platform).startsWith('web')
  const inputValue = web ? { value } : { 'default-value': value }
  return <view className="lf-field">
    <text className="lf-label">{label}</text>
    <input key={label} accessibility-label={label} className="lf-input" type={numeric ? (web ? 'number' : 'digit') : 'text'} {...inputValue} placeholder={placeholder}
      maxlength={max} bindinput={e => change(e.detail.value)} />
  </view>
}
function AccountNoteField({value = '', change}: {value?: string; change: (s: string) => void}) {
  const web = String(SystemInfo.platform).startsWith('web')
  const inputValue = web ? { value } : { 'default-value': value }
  return <view className="lf-field">
    <text className="lf-label">项目备注</text>
    <textarea accessibility-label="项目备注" className="lf-input lf-note-input" {...inputValue}
      placeholder="可选" bindinput={e => change(e.detail.value)}/>
  </view>
}
function Pick({label, value, options, change, locked = false}: {
  label: string; value: string; options: Option[]; change: (s: string) => void; locked?: boolean
}) {
  return <Dropdown variant="field" label={label} value={value} locked={locked} onChange={change}
    items={options.map(a => [a.id, a.currency ? a.name + ' · ' + a.currency : a.name])}/>
}
function Actions({label, submit, onSave, onClose}: ActionProps) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  async function save() {
    if (lock.current) return
    lock.current = true
    setError('')
    try {
      const next = submit()
      setSaving(true)
      await onSave(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败，请重试。')
    } finally {
      lock.current = false
      setSaving(false)
    }
  }
  return <view className="lf-bottom">
    {!!error && <text className="lf-error">{error}</text>}
    <view className="lf-actions">
      <view accessibility-element accessibility-traits="button" className="lf-cancel" bindtap={() => !lock.current && onClose()}><text className="lf-cancel-text">取消</text></view>
      <view accessibility-element accessibility-traits="button" className="lf-save" bindtap={save}><text className="lf-save-text">{saving ? '正在保存…' : label}</text></view>
    </view>
  </view>
}
type ActionProps = { label: string; submit: () => Book; onSave: Props['onSave']; onClose: Props['onClose'] }

function useFields(initial: Fields) {
  const [values, setValues] = useState(initial)
  const change = (key: string, value: string) => setValues(prev => ({ ...prev, [key]: value }))
  return { values, change }
}
function TimeNote({values, change, label}: ReturnType<typeof useFields> & {label: string}) {
  return <view>
    <LedgerField label={label + '（YYYY-MM-DD HH:mm）'} value={values.at} change={s => change('at', s)} placeholder="留空使用当前时间" max={16}/>
    <LedgerField label="备注" value={values.note} change={s => change('note', s)} placeholder="可选"/>
  </view>
}

function Entry({book, request, original, onClose, onSave}: FormProps) {
  const {values, change} = useFields({ at: now().replace('T', ' '), type: request.type || 'salary', ...original, ...(original ? { at: original.at.replace('T', ' ') } : {}) })
  const type = values.type
  const isTransfer = type === 'transfer' || type === 'fx'
  const isShares = type === 'grant' || type === 'vest'
  const isInvestment = ['buy', 'redeem', 'payout'].includes(type)
  const isCash = type === 'salary' || type === 'expense'
  const cash = book.accounts.filter(a => a.kind === 'cash')
  const accounts = book.accounts.filter(a => {
    if (isShares || (type === 'payout' && request.page === 'equity' && !original)) return a.kind === 'private_equity'
    if (type === 'payout') return a.kind === 'private_equity' || a.kind === 'investment'
    if (isInvestment) return a.kind === 'investment'
    return type === 'loan_payment' && a.kind === 'loan'
  })
  const preferred = request.account || ''
  const select = (list: Account[], key: string, initial = '') =>
    list.find(a => a.id === (values[key] || initial)) || (list.length === 1 ? list[0] : undefined)
  const a = select(accounts, 'account', preferred)
  const from = select(cash, 'from', preferred)
  const destinations = from ? cash.filter(c => c.id !== from.id && (type === 'fx' ? c.currency !== from.currency : c.currency === from.currency)) : []
  const to = select(destinations, 'to')
  const settlements = isInvestment && a?.kind === 'investment' ? cash.filter(c => c.currency === a.currency) : cash
  const settlement = select(settlements, 'cashAccount', preferred)
  const locked = !!original?.scheduleId
  const fixed = !!original || (request.page === 'equity' && ['vest', 'payout'].includes(request.type || '')) || (request.page === 'loans' && request.type === 'loan_payment')
  const numberField = (key: string, label: string) => <LedgerField label={label} value={values[key]} change={s => change(key, s)} numeric placeholder="0.00"/>
  function submit() {
    if (!transactions.some(t => t.id === type)) throw Error('请选择有效的流水类型。')
    const data: Fields = {}
    if (isTransfer) {
      if (!from || !to) throw Error(type === 'fx' ? '请选择两个不同币种的现金账户。' : '请选择两个币种相同的不同现金账户。')
      data.from = from.id
      data.to = to.id
    } else {
      if (!isCash) {
        if (!a) throw Error('请选择这笔流水关联的项目。')
        data.account = a.id
      }
      if (isCash || isInvestment) {
        if (!settlement) throw Error('请选择有效的现金账户，投资结算须使用相同币种。')
        data.cashAccount = settlement.id
      }
    }
    if (type === 'fx') {
      data.fromAmount = decimal(values.fromAmount, '换出金额', true)
      data.toAmount = decimal(values.toAmount, '换入金额', true)
      data.rate = decimal(values.rate, '成交汇率', true)
    } else if (isShares) data.shares = decimal(values.shares, '股数', true)
    else data.amount = decimal(values.amount, type === 'loan_payment' ? '偿还本金' : '金额', true)
    return withRecords(book, [record(type, time(values.at), data, values.note, original)], original)
  }
  const accountLabel = isShares || (type === 'payout' && request.page === 'equity') ? '公司' : type === 'payout' ? '内部股或理财账户' : type === 'loan_payment' ? '贷款账户' : '理财或证券账户'
  const amountLabel = ({salary:'实发金额', expense:'消费金额', buy:'买入 / 转入金额', redeem:'赎回 / 转出金额', transfer:'转账金额', payout:'分红金额', loan_payment:'偿还本金'})[type] || '金额'
  return <view>
    <Pick label="记录类型" value={type} options={transactions} change={s => change('type', s)} locked={fixed}/>
    {isTransfer ? <view>
      <Pick label={type === 'fx' ? '换出账户' : '转出账户'} value={from?.id || ''} options={cash} change={s => change('from', s)}/>
      <Pick label={type === 'fx' ? '换入账户' : '转入账户'} value={to?.id || ''} options={destinations} change={s => change('to', s)}/>
    </view> : <view>
      {!isCash && <Pick label={accountLabel} value={a?.id || ''} options={accounts} change={s => change('account', s)} locked={locked}/>}
      {(isCash || isInvestment) && <Pick label={isCash ? '现金账户' : type === 'payout' ? '到账现金账户' : '结算现金账户'} value={settlement?.id || ''} options={settlements} change={s => change('cashAccount', s)}/>}
    </view>}
    {type === 'fx' ? <view>
      {numberField('fromAmount', '换出金额' + (from ? '（' + from.currency + '）' : ''))}
      {numberField('toAmount', '换入金额' + (to ? '（' + to.currency + '）' : ''))}
      {numberField('rate', '成交汇率（每 1 单位换入币对应的换出币）')}
    </view> : isShares ? numberField('shares', type === 'vest' ? '归属股数' : '授予股数') : numberField('amount', amountLabel)}
    <TimeNote values={values} change={change} label="发生时间"/>
    {locked && <text className="lf-help">{'本期原到期日 ' + original?.dueOn}</text>}
    <Actions label={original ? '保存修改' : '保存记录'} submit={submit} onSave={onSave} onClose={onClose}/>
  </view>
}

type StatusField = { key: string; label: string; optional?: boolean }
function statusFields(kind: string, vestedOnly: boolean): StatusField[] {
  if (kind === 'private_equity') return [
    {key: 'vestedShares', label: '已归属股数'},
    ...(vestedOnly ? [] : [{key: 'unvestedShares', label: '待归属股数', optional: true}]),
  ]
  if (kind === 'loan') return [{key:'principal', label:'剩余本金'}, {key:'annualRatePct', label:'年利率（%）'}]
  return [{key:'amount', label:kind === 'cash' ? '当前余额' : '当前估值'}]
}
function statusType(kind: string) {
  return kind === 'private_equity' ? 'equity_balance' : kind === 'loan' ? 'loan_balance' : 'balance'
}
function statusValues(fields: StatusField[], raw: Fields, prefix = '') {
  const data: Fields = {}
  for (const f of fields) {
    const value = (raw[prefix + f.key] || '').trim()
    if (value || !f.optional) data[f.key] = decimal(value, f.label)
  }
  return data
}
function Check({request, original, book, currency, onSave, onClose}: FormProps) {
  const {values, change} = useFields({ at: now().replace('T', ' '), ...original, ...(original ? {at:original.at.replace('T', ' ')} : {}) })
  const vestedOnly = request.page === 'equity'
  const compatible = book.accounts.filter(a => !original || statusType(a.kind) === original.type)
  const accounts = compatible.filter(a => {
    if (original) return a.id === values.account
    if (request.account) return a.id === request.account
    if (request.page === 'equity' || request.type === 'equity_balance') return a.kind === 'private_equity'
    if (request.page === 'loans' || request.type === 'loan_balance') return a.kind === 'loan' && a.currency === currency
    return ['cash', 'investment'].includes(a.kind) && a.currency === currency
  })
  const latest = useMemo(() => replay(book, undefined, false), [book])
  const prefix = (index: number) => original ? '' : 'row' + index + '.'
  function submit() {
    const at = time(values.at)
    const records: Row[] = []
    accounts.forEach((a, i) => {
      const fields = statusFields(a.kind, vestedOnly)
      if (!original && !fields.some(f => (values[prefix(i) + f.key] || '').trim())) return
      const data = statusValues(fields, values, prefix(i))
      const updated = record(statusType(a.kind), at, {account:a.id, ...data}, values.note, original)
      if (a.kind === 'private_equity' && !vestedOnly && !data.unvestedShares) delete updated.unvestedShares
      records.push(updated)
    })
    if (!records.length) throw Error('至少填写一个项目，留空的项目将跳过。')
    return withRecords(book, records, original)
  }
  return <view>
    <TimeNote values={values} change={change} label="核对时间"/>
    {original && <Pick label="账户 / 项目" value={values.account} options={compatible} change={s => change('account', s)} locked={!!original.scheduleId}/>}
    {accounts.map((a,i) => <view key={a.id} className="lf-section">
      <text className="lf-name">{a.name}</text>
      <text className="lf-help">{a.mortgage ? '填写银行显示的剩余本金和年利率，用于更新后续月供预测。' : '账面推算 ' + (latest.balances[a.id] ?? '—') + ' ' + (a.currency || '股') + (a.kind === 'private_equity' && !vestedOnly ? ' · 待归属 ' + (latest.unvested[a.id] ?? '—') + ' 股' : '')}</text>
      {statusFields(a.kind, vestedOnly).map(f => <LedgerField key={f.key} label={f.label} value={values[prefix(i) + f.key]}
        change={s => change(prefix(i) + f.key, s)} numeric placeholder={f.optional ? '可选' : !original && accounts.length > 1 ? '留空跳过' : '0'}/>)}
    </view>)}
    {!accounts.length && <text className="lf-help">请先添加对应的资产项目。</text>}
    <Actions label={original ? '保存修改' : '保存核对'} submit={submit} onSave={onSave} onClose={onClose}/>
  </view>
}

function NewAccount({request, book, currency, onClose, onSave}: FormProps) {
  const {values, change} = useFields({ kind: request.type || 'cash', currency: currency || 'CNY', at: now().replace('T', ' ') })
  const [withState, setWithState] = useState(false)
  const kind = values.kind
  const equity = kind === 'private_equity'
  const companyOnly = equity && request.page === 'equity'
  const fields = statusFields(kind, companyOnly)
  function submit() {
    const name = (values.name || '').trim()
    if (!name) throw Error(equity ? '请填写公司名称。' : '请填写项目名称。')
    if (!kinds.some(k => k.id === kind)) throw Error('请选择有效的项目类型。')
    if (equity && book.accounts.some(a => a.kind === kind && a.name === name)) throw Error('这家公司已经建档。')
    const account: Account = { id:uid('a'), kind:kind === 'stock' ? 'investment' : kind, name }
    if (values.note?.trim()) account.note = values.note
    if (!equity) account.currency = currencyCode(values.currency, '记账币种')
    if (values.institution?.trim()) account.institution = values.institution.trim()
    if (kind === 'stock') account.category = 'stock'
    else if (kind === 'investment' && values.category?.trim()) {
      account.category = values.category.trim()
      if (account.category === 'stock') throw Error('stock 用于证券账户，请选择单币种证券或填写其他产品类别。')
    }
    const records: Row[] = []
    if (withState) records.push(record(statusType(kind), time(values.at), {account:account.id, ...statusValues(fields, values)}))
    return { ...withRecords(book, records), accounts:[...book.accounts, account] }
  }
  return <view>
    <LedgerField label={equity ? '公司名称' : '项目名称'} value={values.name} change={s => change('name', s)} max={100}/>
    {!companyOnly && <Pick label="项目类型" value={kind} options={kinds} change={s => change('kind', s)} locked={request.page === 'loans'}/>}
    <LedgerField label="机构" value={values.institution} change={s => change('institution', s)} placeholder="可选" max={100}/>
    {!equity && <LedgerField label="记账币种" value={values.currency} change={s => change('currency', s)} placeholder="如 CNY 或 USD" max={3}/>}
    {kind === 'investment' && <LedgerField label="产品类别" value={values.category} change={s => change('category', s)} placeholder="可选" max={80}/>}
    <AccountNoteField value={values.note} change={s => change('note', s)}/>
    <view className="lf-toggle" bindtap={() => setWithState(!withState)}>
      <view className={'lf-checkbox' + (withState ? ' lf-checked' : '')}>{withState && <text className="lf-checkmark">✓</text>}</view>
      <text className="lf-value">{companyOnly ? '同时录入已归属股数' : '同时录入首笔状态'}</text>
    </view>
    {withState && <view>
      {fields.map(f => <LedgerField key={f.key} label={f.label} value={values[f.key]} change={s => change(f.key, s)} numeric placeholder={f.optional ? '可选' : '0'}/>)}
      <LedgerField label="状态时间（YYYY-MM-DD HH:mm）" value={values.at} change={s => change('at', s)} max={16}/>
    </view>}
    <Actions label={companyOnly ? '创建公司' : '创建项目'} submit={submit} onSave={onSave} onClose={onClose}/>
  </view>
}

function EditAccountNote({request, book, onClose, onSave}: FormProps) {
  const account = book.accounts.find(a => a.id === request.account)
  const [note, setNote] = useState(account?.note || '')
  if (!account) return <text className="lf-error">找不到这个项目，请返回后重新打开。</text>
  function submit() {
    const accounts = book.accounts.map(a => {
      if (a.id !== request.account) return a
      const updated = {...a}
      if (note.trim()) updated.note = note
      else delete updated.note
      return updated
    })
    return {...book, accounts}
  }
  return <view>
    <text className="lf-name">{account.name}</text>
    <AccountNoteField value={note} change={setNote}/>
    <Actions label="保存备注" submit={submit} onSave={onSave} onClose={onClose}/>
  </view>
}

const mortgageMethods = [{id:'equal_payment', name:'等额本息'}, {id:'equal_principal', name:'等额本金'}]
const mortgageTermUnits = [{id:'years', name:'年'}, {id:'months', name:'月'}]

function MortgageForm({request, book, currency, onClose, onSave}: FormProps) {
  const existing = book.accounts.find(a => a.id === request.account && a.kind === 'loan')
  const terms = existing?.mortgage
  const {values, change} = useFields({
    currency:currency || 'CNY', principal:terms?.principal || '', annualRatePct:terms?.annualRatePct || '',
    firstDue:terms?.firstDue || '', term:terms ? String(terms.termMonths) : '',
    unit:existing ? 'months' : 'years', method:terms?.method || 'equal_payment',
  })
  const oldPlans = (book.schedules || []).filter(p => !p.deleted && p.account === existing?.id && p.type === 'loan_payment')
  if (request.account && !existing) return <text className="lf-error">找不到这笔贷款，请返回后重新打开。</text>
  const principalLabel = terms ? '预测起始本金' : existing ? '剩余本金' : '贷款本金'
  const dateLabel = terms ? '预测首期还款日' : existing ? '下一次还款日' : '首期还款日'
  const termLabel = terms ? '预测期限' : existing ? '剩余期限' : '贷款期限'

  function submit() {
    const name = values.name?.trim()
    if (!existing && !name) throw Error('请填写贷款名称。')
    const term = values.term.trim()
    if (!/^\d+$/.test(term) || Number(term) < 1) throw Error(termLabel + '须为正整数。')
    const mortgage: Mortgage = {
      principal:decimal(values.principal, principalLabel, true), annualRatePct:decimal(values.annualRatePct, '年利率'),
      firstDue:day(values.firstDue), termMonths:Number(term) * (values.unit === 'years' ? 12 : 1),
      method:values.method === 'equal_principal' ? 'equal_principal' : 'equal_payment',
    }
    validateMortgage(mortgage)
    if (existing) {
      const next = oldPlans.reduce((b, p) => removeSchedule(b, p.id), book)
      return { ...next, accounts:next.accounts.map(a => a.id === existing.id ? { ...a, mortgage } : a) }
    }
    const account: Account = { id:uid('a'), kind:'loan', name, currency:currencyCode(values.currency, '记账币种'), mortgage }
    if (values.institution?.trim()) account.institution = values.institution.trim()
    if (values.note?.trim()) account.note = values.note
    return { ...book, accounts:[...book.accounts, account] }
  }
  return <view>
    {existing ? <text className="lf-name">{existing.name + ' · ' + existing.currency}</text> : <view>
      <LedgerField label="贷款名称" value={values.name} change={s => change('name', s)} max={100}/>
      <LedgerField label="贷款机构" value={values.institution} change={s => change('institution', s)} placeholder="可选" max={100}/>
      <LedgerField label="记账币种" value={values.currency} change={s => change('currency', s)} max={3}/>
    </view>}
    {oldPlans.length > 0 && <text className="lf-help">保存后将停止该贷款的旧周期计划，已生成的记录会保留。</text>}
    <LedgerField label={principalLabel} value={values.principal} change={s => change('principal', s)} numeric/>
    <LedgerField label="年利率（%）" value={values.annualRatePct} change={s => change('annualRatePct', s)} placeholder="如 3.1" numeric/>
    <LedgerField label={dateLabel + '（YYYY-MM-DD）'} value={values.firstDue} change={s => change('firstDue', s)} max={10}/>
    <LedgerField label={termLabel} value={values.term} change={s => change('term', s)} numeric/>
    <Pick label="期限单位" value={values.unit} options={mortgageTermUnits} change={s => change('unit', s)} />
    <Pick label="还款方式" value={values.method} options={mortgageMethods} change={s => change('method', s)} />
    {!existing && <AccountNoteField value={values.note} change={s => change('note', s)}/>}
    <Actions label={existing ? '保存条款' : '创建住房贷款'} submit={submit} onSave={onSave} onClose={onClose}/>
  </view>
}

function Schedule({request, book, onClose, onSave}: FormProps) {
  const target = book.accounts.find(a => a.id === request.account)
  const loan = (target ? target.kind === 'loan' : request.type === 'loan_payment' || request.page === 'loans')
  const accounts = book.accounts.filter(a => a.kind === (loan ? 'loan' : 'private_equity') && !a.mortgage)
  const today = todayDay()
  const {values, change} = useFields({
    account:target?.id || (accounts.length === 1 ? accounts[0].id : ''), startDate:today,
    endDate:today, firstDue:today, intervalMonths:loan ? '1' : '3',
  })
  function submit() {
    if (!accounts.some(a => a.id === values.account)) throw Error('请选择有效的计划项目。')
    const startDate = day(values.startDate), endDate = day(values.endDate), firstDue = day(values.firstDue)
    if (startDate > endDate || firstDue < startDate || firstDue > endDate) throw Error('首次发生日期须在计划的起止日期内。')
    const intervalMonths = Number(values.intervalMonths)
    if (!/^\d+$/.test(values.intervalMonths.trim()) || !Number.isSafeInteger(intervalMonths) || intervalMonths < 1) throw Error('间隔月数须为正整数。')
    const plan: Plan = { id:uid('s'), type:loan ? 'loan_payment' : 'vest', account:values.account,
      startDate, endDate, firstDue, intervalMonths, amount:decimal(values.amount, loan ? '每期偿还本金' : '每期归属股数', true) }
    return { ...book, records:[...book.records], schedules:[...(book.schedules || []), plan] }
  }
  return <view>
    <Pick label={loan ? '贷款账户' : '公司'} value={values.account} options={accounts} change={s => change('account', s)} locked={!!target}/>
    {[['startDate','开始日期'], ['endDate','结束日期'], ['firstDue','首次发生日期']].map(([key,label]) =>
      <LedgerField key={key} label={label + '（YYYY-MM-DD）'} value={values[key]} change={s => change(key, s)} max={10}/>)}
    <LedgerField label="间隔（月）" value={values.intervalMonths} change={s => change('intervalMonths', s)} numeric/>
    <LedgerField label={loan ? '每期偿还本金' : '每期归属股数'} value={values.amount} change={s => change('amount', s)} numeric placeholder="0"/>
    <Actions label="保存计划" submit={submit} onSave={onSave} onClose={onClose}/>
  </view>
}

function Prices({book, original, onSave, onClose}: FormProps) {
  const today = todayDay()
  const accounts = book.accounts.filter(a => a.kind === 'private_equity' && (!original || a.id === original.account))
  const quotes = useMemo(() => replay(book, today + 'T23:59', false).quotes, [book, today])
  const {values, change} = useFields({ date: original?.at.slice(0, 10) || today, price0:original?.price || '' })
  const quoteCurrency = (a: Account, i: number) => values['currency' + i] ?? original?.currency ?? quotes[a.id]?.currency ?? ''
  function submit() {
    const date = day(values.date)
    if (date > todayDay()) throw Error('报价日期最晚为今天。')
    const records: Row[] = []
    accounts.forEach((a, i) => {
      const raw = (values['price' + i] || '').trim()
      if (!raw && !original) return
      const price = decimal(raw, a.name + '的每股单价')
      const currency = currencyCode(quoteCurrency(a, i), a.name + '的报价币种')
      records.push(record('equity_price', date + 'T00:00', {account:a.id, price, currency}, original?.note, original))
    })
    if (!records.length) throw Error('至少填写一家公司的每股单价。')
    return withRecords(book, records, original)
  }
  return <view>
    <LedgerField label="报价日期（YYYY-MM-DD）" value={values.date} change={s => change('date', s)} max={10}/>
    {accounts.map((a, i) => <view key={a.id} className="lf-section">
      <text className="lf-name">{a.name}</text>
      <text className="lf-help">{quotes[a.id] ? '最新报价 ' + quotes[a.id].price + ' ' + quotes[a.id].currency + ' / 股 · ' + quotes[a.id].at.slice(0,10) : '暂无报价'}</text>
      <LedgerField label="每股单价" value={values['price' + i]} change={s => change('price' + i, s)} numeric placeholder="留空跳过"/>
      <LedgerField label="报价币种" value={quoteCurrency(a, i)} change={s => change('currency' + i, s)} placeholder="如 USD" max={3}/>
    </view>)}
    {!accounts.length && <text className="lf-help">请先添加内部股公司。</text>}
    <Actions label="保存报价" submit={submit} onSave={onSave} onClose={onClose}/>
  </view>
}

export function LedgerForm(props: Props) {
  const {book, request} = props
  const original = request.id ? book.records.find(r => r.id === request.id) : undefined
  if (request.id && !original) return <text className="lf-error">找不到这条记录，请返回后重新打开。</text>
  const type = original?.type || request.type || ''
  const key = [request.kind, type, request.id, request.account, request.page].join('/')
  const shared = { ...props, original }
  if (request.kind === 'accountNote') return <EditAccountNote key={key} {...shared}/>
  if (request.kind === 'mortgage') return <MortgageForm key={key} {...shared}/>
  if (request.kind === 'prices' || type === 'equity_price') return <Prices key={key} {...shared}/>
  if (request.kind === 'check' || ['balance','equity_balance','loan_balance'].includes(type)) return <Check key={key} {...shared}/>
  if (request.kind === 'account') return <NewAccount key={key} {...shared}/>
  if (request.kind === 'schedule') return <Schedule key={key} {...shared}/>
  return <Entry key={key} {...shared}/>
}
