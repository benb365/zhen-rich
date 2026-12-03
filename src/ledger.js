const histories = new WeakMap();
const scheduleChecks = new WeakMap();

export function todayDay() {
  const d = new Date();
  return [
    String(d.getFullYear()),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function scheduleDates(plan, through = plan.endDate) {
  const { startDate, endDate, firstDue } = plan;
  const step = Number(plan.intervalMonths);
  if (
    !startDate ||
    !endDate ||
    !firstDue ||
    firstDue < startDate ||
    !Number.isInteger(step) ||
    step < 1
  )
    return [];
  const anchor = new Date(firstDue + "T12:00:00Z");
  if (Number.isNaN(anchor.getTime())) return [];
  const dates = [],
    limit = endDate < through ? endDate : through;
  for (let offset = 0; ; offset += step) {
    const cursor = new Date(anchor);
    cursor.setUTCDate(1);
    cursor.setUTCMonth(cursor.getUTCMonth() + offset);
    if (!Number.isFinite(cursor.getTime()) || cursor.getUTCFullYear() > 9999) break;
    const last = new Date(cursor);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    cursor.setUTCDate(Math.min(anchor.getUTCDate(), last.getUTCDate()));
    const day = cursor.toISOString().slice(0, 10);
    if (day > limit) break;
    dates.push(day);
  }
  return dates;
}

// 同一时刻先入计划流水，手工核对值作为该时刻最终状态。
function byTime(a, b) {
  return a.at.localeCompare(b.at) || Number(!!b.scheduleId) - Number(!!a.scheduleId);
}
function emptyState(book) {
  const balances = Object.create(null),
    unvested = Object.create(null),
    rates = Object.create(null);
  for (const a of book.accounts) {
    balances[a.id] = 0;
    if (a.kind === "loan") rates[a.id] = 0;
  }
  return { balances, unvested, rates, quotes: Object.create(null), seen: new Set() };
}
function copyState(state) {
  return {
    balances: Object.assign(Object.create(null), state.balances),
    unvested: Object.assign(Object.create(null), state.unvested),
    rates: Object.assign(Object.create(null), state.rates),
    quotes: Object.assign(Object.create(null), state.quotes),
    seen: new Set(state.seen),
  };
}
function applyRecord(state, accounts, r) {
  const { balances, unvested, rates, seen } = state;
  const e = {
    ...r,
    income: 0,
    expense: 0,
    profit: 0,
    salary: 0,
    currency:
      accounts[r.cashAccount]?.currency ||
      accounts[r.account]?.currency ||
      accounts[r.from]?.currency ||
      "",
  };
  const n = (x) => Number(x || 0);
  const acc = r.account,
    cash = r.cashAccount;
  if (r.type === "balance") {
    const target = n(r.amount),
      old = balances[acc] || 0;
    e.hasOpening = seen.has(acc);
    if (e.hasOpening) {
      const delta = target - old;
      if (accounts[acc]?.kind === "cash") {
        e.expense = -delta;
      } else if (accounts[acc]?.kind === "investment") e.profit = delta;
    }
    balances[acc] = target;
    seen.add(acc);
  } else if (r.type === "equity_price") {
    state.quotes[acc] = r;
    e.currency = r.currency;
  } else if (r.type === "equity_balance") {
    balances[acc] = n(r.vestedShares);
    if (r.unvestedShares != null) unvested[acc] = n(r.unvestedShares);
    seen.add(acc);
  } else if (r.type === "loan_balance") {
    balances[acc] = n(r.principal);
    rates[acc] = n(r.annualRatePct);
    seen.add(acc);
  } else if (r.type === "loan_payment") {
    balances[acc] = Math.max(0, (balances[acc] || 0) - n(r.amount));
  } else if (r.type === "salary") {
    balances[cash] = (balances[cash] || 0) + n(r.amount);
    e.income = e.salary = n(r.amount);
  } else if (r.type === "expense") {
    balances[cash] = (balances[cash] || 0) - n(r.amount);
    e.expense = n(r.amount);
  } else if (r.type === "buy" || r.type === "redeem") {
    const amount = n(r.amount),
      sign = r.type === "buy" ? 1 : -1;
    balances[acc] = (balances[acc] || 0) + sign * amount;
    balances[cash] = (balances[cash] || 0) - sign * amount;
  } else if (r.type === "payout") {
    balances[cash] = (balances[cash] || 0) + n(r.amount);
    e.income = n(r.amount);
    if (accounts[acc]?.kind === "investment") e.profit = n(r.amount);
  } else if (r.type === "transfer") {
    balances[r.from] = (balances[r.from] || 0) - n(r.amount);
    balances[r.to] = (balances[r.to] || 0) + n(r.amount);
  } else if (r.type === "fx") {
    balances[r.from] = (balances[r.from] || 0) - n(r.fromAmount);
    balances[r.to] = (balances[r.to] || 0) + n(r.toAmount);
  } else if (r.type === "grant") unvested[acc] = (unvested[acc] || 0) + n(r.shares);
  else if (r.type === "vest") {
    const shares = n(r.shares);
    if (unvested[acc] !== undefined) unvested[acc] = Math.max(0, unvested[acc] - shares);
    balances[acc] = (balances[acc] || 0) + shares;
  }
  return e;
}

export function materializeDue(book, day = todayDay()) {
  const plans = book.schedules || [];
  if (!plans.length || scheduleChecks.get(book) === day) return 0;
  const used = new Set(
    book.records.filter((r) => r.scheduleId).map((r) => r.scheduleId + "/" + r.dueOn)
  );
  const recordIds = new Set(book.records.map(r => r.id));
  const pending = [];
  for (const plan of plans) {
    if (plan.deleted) continue;
    const skipped = new Set(plan.skippedDates);
    for (const dueOn of scheduleDates(plan, day)) {
      const key = plan.id + "/" + dueOn;
      if (used.has(key) || skipped.has(dueOn)) continue;
      used.add(key);
      const baseId = "due/" + key;
      let id = baseId;
      for (let suffix = 2; recordIds.has(id); suffix++) id = baseId + "/" + suffix;
      recordIds.add(id);
      pending.push({
        id,
        scheduleId: plan.id,
        dueOn,
        at: dueOn + "T00:00",
        type: plan.type,
        account: plan.account,
        ...(plan.type === "vest" ? { shares: plan.amount } : { amount: plan.amount }),
      });
    }
  }
  if (pending.length) {
    const accounts = Object.fromEntries(book.accounts.map((a) => [a.id, a]));
    const state = emptyState(book),
      fresh = new Set(pending),
      added = [];
    for (const r of [...book.records, ...pending].sort(byTime)) {
      if (fresh.has(r)) {
        const field = r.type === "vest" ? "shares" : "amount";
        const available =
          r.type === "vest"
            ? state.unvested[r.account]
            : state.seen.has(r.account)
            ? state.balances[r.account]
            : undefined;
        if (available !== undefined && available < Number(r[field])) {
          if (available <= 0) continue;
          r[field] = String(available);
        }
        added.push(r);
      }
      applyRecord(state, accounts, r);
    }
    if (added.length) {
      book.records.push(...added);
      histories.delete(book);
    }
    scheduleChecks.set(book, day);
    return added.length;
  }
  scheduleChecks.set(book, day);
  return 0;
}

export function removeRecord(book, id) {
  const record = book.records.find(r => r.id === id);
  if (!record) throw new Error('找不到这条记录。');
  const records = book.records.filter(r => r.id !== id);
  if (!record.scheduleId) return { ...book, records };
  // Use the original due date even if the user moved the transaction to another day.
  const schedules = book.schedules.map(p => p.id === record.scheduleId && !p.deleted
    ? { ...p, skippedDates: [...(p.skippedDates || []), record.dueOn] }
    : p);
  return { ...book, records, schedules };
}

export function removeSchedule(book, id) {
  const hasHistory = book.records.some(r => r.scheduleId === id);
  // Keep the source of posted entries so their ordering and edit rules survive a round trip.
  const schedules = hasHistory ? book.schedules.map(p => p.id === id ? { ...p, deleted: true } : p)
    : book.schedules.filter(p => p.id !== id);
  return { ...book, schedules };
}

// 每个有记录的月份保留期初基线。查任意时点只需从当月基线回放。
export function replay(book, until, includeEvents = true) {
  let h = histories.get(book);
  if (!h) {
    const accounts = Object.fromEntries(book.accounts.map((a) => [a.id, a]));
    const state = emptyState(book),
      events = [],
      checkpoints = new Map();
    for (const r of book.records.slice().sort(byTime)) {
      const month = r.at.slice(0, 7);
      if (!checkpoints.has(month))
        checkpoints.set(month, { index: events.length, state: copyState(state) });
      events.push(applyRecord(state, accounts, r));
    }
    h = { accounts, events, checkpoints, state };
    histories.set(book, h);
  }
  const rows = h.events;
  if (!until || !rows.length || until >= rows[rows.length - 1].at)
    return { ...h.state, events: includeEvents ? rows : [] };
  let lo = 0,
    hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].at <= until) lo = mid + 1;
    else hi = mid;
  }
  if (!lo) return { ...emptyState(book), events: [] };
  const base = h.checkpoints.get(rows[lo - 1].at.slice(0, 7));
  const state = copyState(base.state);
  for (let i = base.index; i < lo; i++) applyRecord(state, h.accounts, rows[i]);
  return { ...state, events: includeEvents ? rows.slice(0, lo) : [] };
}
