import { validateMortgage } from './mortgage.js';

export const FORMAT_VERSION = '0.4';

// The web file picker and both clients use the same validation before replacing a ledger.
export function emptyBook() {
  return { formatVersion: FORMAT_VERSION, accounts: [], records: [], schedules: [] };
}

export function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T12:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function validTime(value) {
  return typeof value === 'string' && validDay(value.slice(0, 10)) && /^.{10}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function index(items, label) {
  const result = new Map();
  for (const item of items) {
    check(typeof item?.id === 'string' && item.id.trim() && !result.has(item.id), label + ' ID 为空或重复');
    result.set(item.id, item);
  }
  return result;
}

export function validateBook(book) {
  check(book && (book.formatVersion === FORMAT_VERSION || book.formatVersion === 4), '无法读取此账本版本，请使用匹配的应用版本。');
  const schedules = book.schedules;
  check(Array.isArray(book.accounts) && Array.isArray(book.records) && Array.isArray(schedules), '缺少账户、记录或周期计划列表。');
  if (book.hiddenTabs !== undefined) check(Array.isArray(book.hiddenTabs) &&
    book.hiddenTabs.every((tab) => ['equity', 'loans'].includes(tab)) &&
    new Set(book.hiddenTabs).size === book.hiddenTabs.length, '隐藏页面设置无效。');
  const accounts = index(book.accounts, '账户');
  const plans = index(schedules, '计划');
  index(book.records, '记录');
  const isCurrency = (value) => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
  const decimal = (v, zero = false) => typeof v === 'string' && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(v) &&
    Number.isFinite(Number(v)) && (zero || Number(v) > 0);
  for (const a of book.accounts) {
    check(['cash', 'investment', 'private_equity', 'loan'].includes(a.kind) && typeof a.name === 'string' && a.name.trim(), '账户缺少有效的类型或名称。');
    check(a.note === undefined || typeof a.note === 'string', a.name + '的备注格式无效。');
    if (a.kind !== 'private_equity') check(isCurrency(a.currency), a.name + '的币种无效');
    if (a.mortgage != null) {
      check(a.kind === 'loan', '只有贷款项目可以保存房贷条款。');
      validateMortgage(a.mortgage);
    }
    for (const k of ['institution','category']) check(a[k] == null || typeof a[k] === 'string', a.name + '的分类或机构无效');
  }
  for (const p of schedules) {
    const kind = accounts.get(p.account)?.kind;
    check(p.deleted == null || typeof p.deleted === 'boolean', '周期计划删除状态无效。');
    check(!accounts.get(p.account)?.mortgage || p.deleted, '房贷不能同时使用周期还本计划。');
    check((p.type === 'vest' && kind === 'private_equity') || (p.type === 'loan_payment' && kind === 'loan'), '周期计划的项目或类型无效。');
    check([p.startDate,p.firstDue,p.endDate].every(validDay) && p.startDate <= p.firstDue && p.firstDue <= p.endDate &&
      Number.isInteger(p.intervalMonths) && p.intervalMonths > 0 && decimal(p.amount), '周期计划的日期、间隔或数量无效。');
    if (p.skippedDates != null) check(Array.isArray(p.skippedDates) && p.skippedDates.every(validDay) &&
      new Set(p.skippedDates).size === p.skippedDates.length, '计划跳过的日期列表无效。');
  }
  const due = new Set();
  for (const r of book.records) {
    const a = accounts.get(r.account), cash = accounts.get(r.cashAccount), from = accounts.get(r.from), to = accounts.get(r.to);
    check(validTime(r.at), '记录 ' + r.id + ' 的时间无效。');
    check(r.note == null || typeof r.note === 'string','备注格式无效。');
    let ok = false;
    switch (r.type) {
      case 'balance': ok = (a?.kind === 'cash' || a?.kind === 'investment') && decimal(r.amount,true); break;
      case 'equity_balance': ok = a?.kind === 'private_equity' && decimal(r.vestedShares,true) && (r.unvestedShares == null || decimal(r.unvestedShares,true)); break;
      case 'equity_price': ok = a?.kind === 'private_equity' && decimal(r.price,true) && isCurrency(r.currency); break;
      case 'loan_balance': ok = a?.kind === 'loan' && decimal(r.principal,true) && decimal(r.annualRatePct,true); break;
      case 'loan_payment': ok = a?.kind === 'loan' && decimal(r.amount); break;
      case 'grant': case 'vest': ok = a?.kind === 'private_equity' && decimal(r.shares); break;
      case 'salary': case 'expense': ok = cash?.kind === 'cash' && decimal(r.amount); break;
      case 'buy': case 'redeem': case 'payout':
        ok = cash?.kind === 'cash' && decimal(r.amount) && ((a?.kind === 'investment' && a.currency === cash.currency) || (r.type === 'payout' && a?.kind === 'private_equity')); break;
      case 'transfer': case 'fx':
        ok = from?.kind === 'cash' && to?.kind === 'cash' && from.id !== to.id &&
          (r.type === 'transfer' ? from.currency === to.currency && decimal(r.amount) :
            from.currency !== to.currency && decimal(r.fromAmount) && decimal(r.toAmount) && decimal(r.rate)); break;
    }
    check(ok, '记录 ' + r.id + ' 的类型、关联账户或数值无效。');
    if (r.scheduleId != null || r.dueOn != null) {
      const plan = plans.get(r.scheduleId), key = r.scheduleId + '/' + r.dueOn;
      check(plan && r.account === plan.account && r.type === plan.type && validDay(r.dueOn) && !due.has(key) &&
        !plan.skippedDates?.includes(r.dueOn), '周期记录的来源或到期日无效。');
      due.add(key);
    }
  }
  return { ...book, formatVersion: FORMAT_VERSION, records: book.records.slice(), schedules };
}

export function parseBook(raw) {
  let value;
  try { value = JSON.parse(raw.replace(/^\uFEFF/, '')); }
  catch { throw new Error('无法解析账本 JSON。请检查内容是否完整，并去掉代码块标记和前后的说明。'); }
  return validateBook(value);
}
