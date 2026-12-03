import { FORMAT_VERSION } from './validate.js';

export const seedLedger = {
  formatVersion: FORMAT_VERSION,
  accounts: [
    { id: "cmb", kind: "cash", name: "招行活期", institution: "招商银行", currency: "CNY" },
    { id: "icbc", kind: "cash", name: "工行活期", institution: "工商银行", currency: "CNY" },
    { id: "abc", kind: "cash", name: "农行活期", institution: "农业银行", currency: "CNY" },
    { id: "cmb-usd", kind: "cash", name: "招行美元", institution: "招商银行", currency: "USD" },
    {
      id: "cmb-wealth",
      kind: "investment",
      name: "招行稳健理财",
      institution: "招商银行",
      currency: "CNY",
      category: "固收理财",
    },
    {
      id: "icbc-wealth",
      kind: "investment",
      name: "工行短债理财",
      institution: "工商银行",
      currency: "CNY",
      category: "短债理财",
    },
    {
      id: "broker",
      kind: "investment",
      name: "华泰证券",
      institution: "华泰证券",
      currency: "CNY",
      category: "stock",
    },
    {
      id: "usd-wealth",
      kind: "investment",
      name: "美元稳健理财",
      institution: "招商银行",
      currency: "USD",
      category: "外币理财",
    },
    { id: "equity", kind: "private_equity", name: "青岚科技", institution: "青岚科技" },
    { id: "equity-b", kind: "private_equity", name: "松原数据", institution: "松原数据" },
    { id: "mortgage", kind: "loan", name: "住房贷款", institution: "工商银行", currency: "CNY" },
  ],
  records: [],
  schedules: [
    {
      id: "plan-equity",
      type: "vest",
      account: "equity-b",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      firstDue: "2026-03-31",
      intervalMonths: 3,
      amount: "100",
    },
    {
      id: "plan-loan",
      type: "loan_payment",
      account: "mortgage",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      firstDue: "2026-01-31",
      intervalMonths: 1,
      amount: "3500",
    },
  ],
};

const _r = (id, type, at, fields, note) => ({
  id,
  type,
  at,
  ...fields,
  ...(note ? { note } : {}),
});
const _records = [
  _r("b-cmb-25", "balance", "2025-11-01T09:00", { account: "cmb", amount: "180000" }),
  _r("b-icbc-25", "balance", "2025-11-01T09:01", { account: "icbc", amount: "95000" }),
  _r("b-abc-25", "balance", "2025-11-01T09:02", { account: "abc", amount: "62000" }),
  _r("b-usd-25", "balance", "2025-11-01T09:03", { account: "cmb-usd", amount: "1200" }),
  _r("b-w1-25", "balance", "2025-11-01T09:04", { account: "cmb-wealth", amount: "78000" }),
  _r("b-w2-25", "balance", "2025-11-01T09:05", { account: "icbc-wealth", amount: "46000" }),
  _r("b-stock-25", "balance", "2025-11-01T09:06", { account: "broker", amount: "110000" }),
  _r("b-uw-25", "balance", "2025-11-01T09:07", { account: "usd-wealth", amount: "3000" }),
  _r("b-eq-25", "equity_balance", "2025-11-01T09:08", {
    account: "equity",
    vestedShares: "2400",
    unvestedShares: "7200",
  }),
  _r("b-loan-25", "loan_balance", "2025-11-01T09:09", {
    account: "mortgage",
    principal: "680000",
    annualRatePct: "3.25",
  }),
  _r("salary-25-11", "salary", "2025-11-28T09:00", { cashAccount: "cmb", amount: "32000" }),
  _r(
    "expense-25-11",
    "expense",
    "2025-11-28T20:00",
    { cashAccount: "cmb", amount: "6800" },
    "日常消费"
  ),
  _r("buy-25-11", "buy", "2025-11-29T10:00", {
    account: "cmb-wealth",
    cashAccount: "cmb",
    amount: "10000",
  }),
  _r("bal-cmb-25-11", "balance", "2025-11-30T20:00", { account: "cmb", amount: "193000" }),
  _r("bal-w1-25-11", "balance", "2025-11-30T20:01", { account: "cmb-wealth", amount: "88200" }),
  _r("fx-1", "fx", "2025-12-06T10:00", {
    from: "cmb",
    to: "cmb-usd",
    fromAmount: "7130",
    toAmount: "1000",
    rate: "7.13",
  }),
  _r("salary-26-01", "salary", "2026-01-28T09:00", { cashAccount: "cmb", amount: "33000" }),
  _r(
    "expense-26-01",
    "expense",
    "2026-01-29T20:00",
    { cashAccount: "cmb", amount: "7200" },
    "日常消费"
  ),
  _r("bal-cmb-26-01", "balance", "2026-01-31T20:00", { account: "cmb", amount: "211000" }),
  _r("bal-w1-26-01", "balance", "2026-01-31T20:01", { account: "cmb-wealth", amount: "79000" }),
  _r("salary-26-03", "salary", "2026-03-28T09:00", { cashAccount: "cmb", amount: "33000" }),
  _r(
    "expense-26-03",
    "expense",
    "2026-03-29T20:00",
    { cashAccount: "cmb", amount: "6500" },
    "日常消费"
  ),
  _r("buy-26-03", "buy", "2026-03-30T10:00", {
    account: "icbc-wealth",
    cashAccount: "icbc",
    amount: "8000",
  }),
  _r("bal-cmb-26-03", "balance", "2026-03-31T20:00", { account: "cmb", amount: "237000" }),
  _r("bal-icbc-26-03", "balance", "2026-03-31T20:01", { account: "icbc", amount: "87000" }),
  _r("bal-w2-26-03", "balance", "2026-03-31T20:02", { account: "icbc-wealth", amount: "54300" }),
  _r("vest-26-04", "vest", "2026-04-15T12:00", { account: "equity", shares: "600" }),
  _r("grant-26-04", "grant", "2026-04-16T12:00", { account: "equity", shares: "1200" }),
  _r(
    "payout-26-05",
    "payout",
    "2026-05-10T10:00",
    { account: "equity", cashAccount: "abc", amount: "2400" },
    "内部股分红"
  ),
  _r("fx-2", "fx", "2026-05-18T10:00", {
    from: "cmb",
    to: "cmb-usd",
    fromAmount: "7280",
    toAmount: "1000",
    rate: "7.28",
  }),
  _r("salary-26-06", "salary", "2026-06-28T09:00", { cashAccount: "cmb", amount: "34000" }),
  _r(
    "expense-26-06",
    "expense",
    "2026-06-29T20:00",
    { cashAccount: "cmb", amount: "7300" },
    "日常消费"
  ),
  _r("bal-cmb-26-06", "balance", "2026-06-30T20:00", { account: "cmb", amount: "261000" }),
  _r("bal-abc-26-06", "balance", "2026-06-30T20:01", { account: "abc", amount: "68000" }),
  _r("bal-broker-26-06", "balance", "2026-06-30T20:02", { account: "broker", amount: "128000" }),
  _r("loan-26-06", "loan_balance", "2026-06-30T20:03", {
    account: "mortgage",
    principal: "642000",
    annualRatePct: "3.15",
  }),
  _r("salary-26-08", "salary", "2026-08-28T09:00", { cashAccount: "cmb", amount: "34000" }),
  _r(
    "expense-26-08",
    "expense",
    "2026-08-29T20:00",
    { cashAccount: "cmb", amount: "7800" },
    "日常消费"
  ),
  _r("redeem-26-08", "redeem", "2026-08-30T10:00", {
    account: "cmb-wealth",
    cashAccount: "cmb",
    amount: "12000",
  }),
  _r("bal-cmb-26-08", "balance", "2026-08-31T20:00", { account: "cmb", amount: "299000" }),
  _r("bal-w1-26-08", "balance", "2026-08-31T20:01", { account: "cmb-wealth", amount: "68100" }),
  _r("bal-usd-26-09", "balance", "2026-09-30T20:00", { account: "cmb-usd", amount: "2200" }),
  _r("bal-uw-26-09", "balance", "2026-09-30T20:01", { account: "usd-wealth", amount: "3120" }),
  _r("salary-26-10", "salary", "2026-10-28T09:00", { cashAccount: "cmb", amount: "35000" }),
  _r(
    "expense-26-10",
    "expense",
    "2026-10-29T20:00",
    { cashAccount: "cmb", amount: "8100" },
    "日常消费"
  ),
  _r("bal-cmb-26-10", "balance", "2026-10-31T20:00", { account: "cmb", amount: "324000" }),
  _r("bal-stock-26-10", "balance", "2026-10-31T20:01", { account: "broker", amount: "136000" }),
  _r("salary-26-11", "salary", "2026-11-28T09:00", { cashAccount: "cmb", amount: "35000" }),
  _r(
    "expense-26-11",
    "expense",
    "2026-11-29T20:00",
    { cashAccount: "cmb", amount: "8500" },
    "日常消费"
  ),
  _r(
    "payout-26-11",
    "payout",
    "2026-11-29T21:00",
    { account: "cmb-wealth", cashAccount: "abc", amount: "900" },
    "理财派息"
  ),
  _r("bal-cmb-26-11", "balance", "2026-11-30T20:00", { account: "cmb", amount: "350000" }),
  _r("bal-icbc-26-11", "balance", "2026-11-30T20:01", { account: "icbc", amount: "101000" }),
  _r("bal-abc-26-11", "balance", "2026-11-30T20:02", { account: "abc", amount: "73500" }),
  _r("bal-w1-26-11", "balance", "2026-11-30T20:03", { account: "cmb-wealth", amount: "58900" }),
  _r("bal-w2-26-11", "balance", "2026-11-30T20:04", { account: "icbc-wealth", amount: "55900" }),
  _r("bal-stock-26-11", "balance", "2026-11-30T20:05", { account: "broker", amount: "142000" }),
  _r("bal-usd-26-11", "balance", "2026-11-30T20:06", { account: "cmb-usd", amount: "2180" }),
  _r("bal-uw-26-11", "balance", "2026-11-30T20:07", { account: "usd-wealth", amount: "3145" }),
  _r("bal-eq-26-11", "equity_balance", "2026-11-30T20:08", {
    account: "equity",
    vestedShares: "3300",
    unvestedShares: "8400",
  }),
  _r("loan-26-11", "loan_balance", "2026-11-30T20:09", {
    account: "mortgage",
    principal: "618000",
    annualRatePct: "3.15",
  }),
];
seedLedger.records.push(
  ..._records,
  _r("eq-price-26-11", "equity_price", "2026-11-28T00:00", {
    account: "equity",
    currency: "USD",
    price: "12.50",
  }),
  _r("eq-b-opening", "equity_balance", "2026-01-01T09:00", {
    account: "equity-b",
    vestedShares: "0",
    unvestedShares: "800",
  }),
  _r("eq-b-check", "equity_balance", "2026-07-01T09:00", {
    account: "equity-b",
    vestedShares: "220",
    unvestedShares: "580",
  })
);
