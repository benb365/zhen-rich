const decimal = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
// Leave room for a decimal digit and carry during interest multiplication.
const maxCents = 900719925474099;

function cents(value, fromRecord = false) {
  if (typeof value !== 'string' || !decimal.test(value))
    throw new Error('房贷本金须为十进制金额。');
  const [whole, fraction = ''] = value.split('.');
  if (!fromRecord && /[1-9]/.test(fraction.slice(2)))
    throw new Error('房贷本金最多保留两位小数。');
  const amount = Number(whole + fraction.padEnd(2, '0').slice(0, 2)) +
    (fromRecord && fraction[2] >= '5' ? 1 : 0);
  if (amount > maxCents || (!fromRecord && amount === 0))
    throw new Error('房贷本金超出可计算范围。');
  return amount;
}

function monthlyRate(value) {
  if (typeof value !== 'string' || !decimal.test(value) || !Number.isFinite(Number(value)))
    throw new Error('房贷年利率须为非负十进制数。');
  const [whole, fraction = ''] = value.replace(/(\.\d*?)0+$/, '$1').split('.');
  return {
    digits: whole + fraction,
    scale: fraction.length,
    number: Number(value) / 1200,
  };
}

function interestCents(balance, rate) {
  if (!balance || !rate.number) return 0;
  // Multiply the rate's decimal digits by the balance without losing precision.
  let product = '', carry = 0;
  for (let i = rate.digits.length - 1; i >= 0; i--) {
    const value = balance * Number(rate.digits[i]) + carry;
    product = String(value % 10) + product;
    carry = Math.floor(value / 10);
  }
  // Monthly rate divides the annual percentage by 1200. Drop the fractional
  // digits and two more places, then divide by 12 and round on a remainder of 6.
  const digits = (String(carry) + product).slice(0, -(rate.scale + 2));
  let amount = 0, remainder = 0;
  for (const digit of digits) {
    const value = remainder * 10 + Number(digit);
    amount = amount * 10 + Math.floor(value / 12);
    if (amount > maxCents) throw new Error('房贷月供超出可计算范围。');
    remainder = value % 12;
  }
  return amount + (remainder >= 6 ? 1 : 0);
}

function installment(balance, rate, months, method) {
  if (method === 'equal_principal' || !rate.number)
    return Math.floor((balance + Math.floor(months / 2)) / months);
  const factor = -Math.expm1(-months * Math.log1p(rate.number));
  const amount = Math.round(balance * (rate.number / factor));
  if (!Number.isFinite(amount) || amount > maxCents)
    throw new Error('房贷月供超出可计算范围。');
  return amount;
}

function lastOfMonth(date) {
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return end.getUTCDate();
}

function dueDate(anchor, offset) {
  const date = new Date(anchor);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const end = lastOfMonth(date);
  const day = anchor.getUTCDate();
  date.setUTCDate(day === lastOfMonth(anchor) ? end : Math.min(day, end));
  return date;
}

function mortgageTerms(terms) {
  const { principal, annualRatePct, firstDue, termMonths, method } = terms ?? {};
  if (typeof firstDue !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(firstDue))
    throw new Error('房贷首期还款日期无效。');
  const anchor = new Date(firstDue + 'T12:00:00Z');
  if (!Number.isFinite(anchor.getTime()) || anchor.toISOString().slice(0, 10) !== firstDue)
    throw new Error('房贷首期还款日期无效。');
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 1200)
    throw new Error('房贷期限须为 1 到 1200 个整月。');
  if (dueDate(anchor, termMonths - 1).getUTCFullYear() > 9999)
    throw new Error('房贷最后一期还款日期超出范围。');
  if (method !== 'equal_payment' && method !== 'equal_principal')
    throw new Error('房贷还款方式无效。');
  const balance = cents(principal);
  const rate = monthlyRate(annualRatePct);
  const amount = installment(balance, rate, termMonths, method);
  if (interestCents(balance, rate) + balance > maxCents)
    throw new Error('房贷月供超出可计算范围。');
  return { anchor, balance, rate, amount };
}

export function validateMortgage(terms) {
  mortgageTerms(terms);
}

export function mortgageForecast(book, account) {
  if (!account.mortgage) return [];
  const { firstDue, termMonths, method } = account.mortgage;
  let { anchor, balance, rate, amount } = mortgageTerms(account.mortgage);
  const checks = book.records.filter(record => record.type === 'loan_balance' &&
    record.account === account.id && record.at.slice(0, 10) >= firstDue)
    .sort((a, b) => a.at.localeCompare(b.at));
  let nextCheck = 0;
  const rows = [];

  function rebase(record, months) {
    balance = cents(record.principal, true);
    rate = monthlyRate(record.annualRatePct);
    if (months > 0) amount = installment(balance, rate, months, method);
  }

  for (let month = 0; month < termMonths; month++) {
    const date = dueDate(anchor, month).toISOString().slice(0, 10);
    const months = termMonths - month;
    let previous, sameDay;
    while (nextCheck < checks.length && checks[nextCheck].at.slice(0, 10) <= date) {
      const record = checks[nextCheck++];
      if (record.at.slice(0, 10) === date) sameDay = record;
      else previous = record;
    }
    if (previous) rebase(previous, months);
    const interest = interestCents(balance, rate);
    let principal = method === 'equal_principal' ? amount : amount - interest;
    if (principal < 0) principal = 0;
    if (months === 1 || principal > balance) principal = balance;
    const payment = principal + interest;
    if (payment > maxCents) throw new Error('房贷月供超出可计算范围。');
    balance -= principal;
    // 到期日核对的是还款后的余额，保留这期已算出的预计月供。
    if (sameDay) rebase(sameDay, months - 1);
    rows.push({
      date,
      payment: payment / 100,
      principal: principal / 100,
      interest: interest / 100,
      balance: balance / 100,
    });
  }
  return rows;
}
