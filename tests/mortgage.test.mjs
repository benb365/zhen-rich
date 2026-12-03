import test from 'node:test';
import assert from 'node:assert/strict';
import { mortgageForecast, validateMortgage } from '../src/mortgage.js';

const terms = {
  principal: '1000', annualRatePct: '12', firstDue: '2024-02-29',
  termMonths: 3, method: 'equal_payment',
};
const account = { id: 'home', mortgage: terms };
const forecast = (overrides = {}, records = []) =>
  mortgageForecast({ records }, { ...account, mortgage: { ...terms, ...overrides } });
const check = (at, principal, annualRatePct, account = 'home') =>
  ({ type: 'loan_balance', account, at, principal, annualRatePct });

test('等额本息按月末还款，最后一期结清分位差额', () => {
  assert.deepEqual(forecast(), [
    { date: '2024-02-29', payment: 340.02, principal: 330.02, interest: 10, balance: 669.98 },
    { date: '2024-03-31', payment: 340.02, principal: 333.32, interest: 6.7, balance: 336.66 },
    { date: '2024-04-30', payment: 340.03, principal: 336.66, interest: 3.37, balance: 0 },
  ]);
});

test('等额本金保持每期本金一致，非月末在短月后恢复原日', () => {
  assert.deepEqual(forecast({ firstDue: '2024-01-30', method: 'equal_principal' }), [
    { date: '2024-01-30', payment: 343.33, principal: 333.33, interest: 10, balance: 666.67 },
    { date: '2024-02-29', payment: 340, principal: 333.33, interest: 6.67, balance: 333.34 },
    { date: '2024-03-30', payment: 336.67, principal: 333.34, interest: 3.33, balance: 0 },
  ]);
});

test('两种还款方式都支持零利率，半分利息向上舍入', () => {
  for (const method of ['equal_payment', 'equal_principal']) {
    const rows = forecast({ annualRatePct: '0', method });
    assert.deepEqual(rows.map(row => row.payment), [333.33, 333.33, 333.34]);
    assert.deepEqual(rows.map(row => row.interest), [0, 0, 0]);
    assert.equal(rows.at(-1).balance, 0);
  }
  assert.equal(forecast({ principal: '1', annualRatePct: '6', termMonths: 1 })[0].interest, 0.01);
});

test('到期当天保留该期月供，间隔内核对后按剩余期限重算', () => {
  const records = [
    check('2024-03-02T10:00', '400', '24'),
    check('2024-02-29T18:00', '500', '0'),
    check('2024-02-29T08:00', '600', '12'),
  ];
  const rows = forecast({}, records);
  assert.deepEqual(rows[0], { ...forecast()[0], balance: 500 });
  assert.deepEqual(forecast({}, records.slice(1)).map(row => row.payment), [340.02, 250, 250]);
  assert.deepEqual(rows.slice(1), [
    { date: '2024-03-31', payment: 206.02, principal: 198.02, interest: 8, balance: 201.98 },
    { date: '2024-04-30', payment: 206.02, principal: 201.98, interest: 4.04, balance: 0 },
  ]);
});

test('从下次还款日起算时，旧核对及实际和计划还本均不改变预测', () => {
  const records = [
    check('2024-02-28T09:00', '250', '0'),
    check('2024-03-01T09:00', '300', '0', 'another-loan'),
    { type: 'loan_payment', account: 'home', at: '2024-03-01T09:00', amount: '30' },
    { type: 'loan_payment', account: 'home', at: '2024-03-31T00:00', amount: '30', scheduleId: 'plan' },
  ];
  const original = structuredClone(records);
  assert.deepEqual(forecast({}, records), forecast());
  assert.deepEqual(records, original);
  assert.deepEqual(mortgageForecast({ records }, { id: 'home' }), []);
});

test('历史核对金额四舍五入到分，结清后未来期次为零', () => {
  const records = [
    check('2024-03-01T09:00', '20.015', '0'),
    check('2024-03-31T09:00', '0', '0'),
  ];
  assert.deepEqual(forecast({}, records).slice(1), [
    { date: '2024-03-31', payment: 10.01, principal: 10.01, interest: 0, balance: 0 },
    { date: '2024-04-30', payment: 0, principal: 0, interest: 0, balance: 0 },
  ]);
});

test('校验无效日期、到期溢出、期限、方式、利率和本金精度', () => {
  for (const [overrides, expected] of [
    [{ firstDue: '2025-02-29' }, /首期还款日期/],
    [{ firstDue: '9999-12-31' }, /最后一期/],
    [{ termMonths: 1201 }, /期限/],
    [{ termMonths: 1.5 }, /期限/],
    [{ method: 'unknown' }, /还款方式/],
    [{ annualRatePct: '-1' }, /年利率/],
    [{ annualRatePct: '999999999999999' }, /月供/],
    [{ principal: '45035996273704.96' }, /本金超出/],
    [{ principal: '1.005' }, /两位小数/],
    [{ principal: '0' }, /本金超出/],
  ]) assert.throws(() => validateMortgage({ ...terms, ...overrides }), expected);
  assert.doesNotThrow(() => validateMortgage({ ...terms, annualRatePct: '0', termMonths: 1200 }));
});
