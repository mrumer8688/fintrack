/**
 * Local verification only (npm run test:step4): in-memory MongoDB +
 * the real Express app over HTTP. Covers accounts/transfers,
 * categories, transaction balance maths, budgets, goals, bills,
 * reports + CSV, insights/health, dashboard, settings, and strict
 * per-user isolation. Never touches Atlas, needs no real password.
 */
import { mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db';
import { createApp } from '../src/app';
import { Account } from '../src/models/Account';
import { Bill } from '../src/models/Bill';
import { Budget } from '../src/models/Budget';
import { Category } from '../src/models/Category';
import { Goal } from '../src/models/Goal';
import { Transaction } from '../src/models/Transaction';
import { User } from '../src/models/User';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`[verify] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (ok) passed += 1;
  else failed += 1;
}

const DAY = 24 * 60 * 60 * 1000;
const iso = (date: Date) => date.toISOString();
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY);

async function main(): Promise<void> {
  const dbPath = join(__dirname, '..', '.tmp-mongo-verify-step4');
  mkdirSync(dbPath, { recursive: true });
  const mongod = await MongoMemoryServer.create({ instance: { dbPath } });
  const server = createApp().listen(0);
  try {
    await connectDb(mongod.getUri('fintrack'));
    await Promise.all([
      User.init(), Account.init(), Category.init(), Transaction.init(),
      Budget.init(), Goal.init(), Bill.init(),
    ]);
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}/api`;
    const req = async (method: string, path: string, token?: string, body?: unknown) => {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await res.text();
      let json: any = {};
      try { json = JSON.parse(text); } catch { /* CSV etc. */ }
      return { status: res.status, json, text, headers: res.headers };
    };
    const balanceOf = async (token: string, name: string): Promise<number> => {
      const { json } = await req('GET', '/accounts', token);
      return json.accounts.find((a: any) => a.name === name)?.balance;
    };

    /* ---------------- setup: two users ---------------- */
    const signupA = await req('POST', '/auth/signup', undefined, {
      name: 'User A', email: 'a.step4@example.com', password: 'password-a-123',
    });
    const signupB = await req('POST', '/auth/signup', undefined, {
      name: 'User B', email: 'b.step4@example.com', password: 'password-b-123',
    });
    const tokenA = signupA.json.token as string;
    const tokenB = signupB.json.token as string;
    check('two users signed up', signupA.status === 201 && signupB.status === 201 && !!tokenA && !!tokenB);

    const unauth = await Promise.all([
      req('GET', '/accounts'), req('GET', '/transactions'), req('GET', '/dashboard'),
      req('GET', '/settings'), req('GET', '/insights'), req('GET', '/reports'),
    ]);
    check('all Step 4 routes require auth (401)', unauth.every((r) => r.status === 401));

    /* ---------------- accounts ---------------- */
    const accountsA = await req('GET', '/accounts', tokenA);
    check('A starts with 4 default accounts, total 0',
      accountsA.json.accounts.length === 4 && accountsA.json.totalBalance === 0);
    const bank = accountsA.json.accounts.find((a: any) => a.name === 'Bank');
    const cash = accountsA.json.accounts.find((a: any) => a.name === 'Cash');

    const savingsRes = await req('POST', '/accounts', tokenA, {
      name: 'Savings', type: 'bank', initialBalance: 10000, color: '#1971c2',
    });
    const savings = savingsRes.json.account;
    check('create account with opening balance -> 201',
      savingsRes.status === 201 && savings.balance === 10000 && savings.currency === 'PKR');
    check('totalBalance includes new account',
      (await req('GET', '/accounts', tokenA)).json.totalBalance === 10000);
    const badAccount = await req('POST', '/accounts', tokenA, { name: 'X', type: 'vault' });
    check('invalid account type -> 400 with fields',
      badAccount.status === 400 && !!badAccount.json.fields?.type);

    // Money rounding: 0.1 + 0.2 must be exactly 0.3.
    const roundAccount = (await req('POST', '/accounts', tokenA, {
      name: 'Round', type: 'cash', initialBalance: 0.1,
    })).json.account;
    const roundTx = await req('POST', '/transactions', tokenA, {
      type: 'income', amount: 0.2, category: 'Salary', accountId: roundAccount.id,
    });
    check('balance maths rounded to 2dp (0.1 + 0.2 = 0.3)',
      (await balanceOf(tokenA, 'Round')) === 0.3);
    await req('DELETE', `/transactions/${roundTx.json.transaction.id}`, tokenA);
    const roundDeleted = await req('DELETE', `/accounts/${roundAccount.id}`, tokenA);
    check('delete account without transactions ok', roundDeleted.status === 200);

    /* ---------------- categories ---------------- */
    const categoriesA = await req('GET', '/categories', tokenA);
    check('default categories listed (10, isDefault)',
      categoriesA.json.categories.filter((c: any) => c.isDefault).length === 10 &&
        categoriesA.json.categories.some((c: any) => c.name === 'Food'));
    const pets = await req('POST', '/categories', tokenA, { name: 'Pets', kind: 'expense', color: '#7048e8' });
    check('create custom category -> 201',
      pets.status === 201 && pets.json.category.isDefault === false);
    const petsDup = await req('POST', '/categories', tokenA, { name: 'pets', kind: 'expense' });
    check('duplicate own category (case-insensitive) -> 409', petsDup.status === 409);

    /* ---------------- transactions + balance maths ---------------- */
    const salary = await req('POST', '/transactions', tokenA, {
      type: 'income', amount: 50000, category: 'Salary', accountId: bank.id,
      merchant: 'Employer', note: 'Monthly salary', date: iso(new Date()),
    });
    check('income transaction -> 201, Bank = 50000',
      salary.status === 201 && (await balanceOf(tokenA, 'Bank')) === 50000);
    const food = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 1200, category: 'Food', accountId: bank.id,
      merchant: 'Cafe', note: 'Lunch', date: iso(new Date()),
    });
    const transport = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 500, category: 'Transport', accountId: bank.id, merchant: 'Metro',
    });
    check('expenses deduct from Bank (48300)', (await balanceOf(tokenA, 'Bank')) === 48300);
    const badTx = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: -5, category: 'Food', accountId: bank.id,
    });
    check('negative amount -> 400 with fields.amount',
      badTx.status === 400 && !!badTx.json.fields?.amount);

    const search = await req('GET', '/transactions?search=cafe', tokenA);
    check('search matches merchant, totals over filtered set',
      search.json.total === 1 && search.json.totals.expenses === 1200 && search.json.totals.income === 0);
    const expensesOnly = await req('GET', '/transactions?type=expense', tokenA);
    check('type filter + totals', expensesOnly.json.total === 2 && expensesOnly.json.totals.expenses === 1700);
    const paged = await req('GET', '/transactions?limit=2&page=2', tokenA);
    check('pagination page/pages/total',
      paged.json.transactions.length === 1 && paged.json.page === 2 && paged.json.pages === 2 && paged.json.total === 3);

    // Edit: amount + account change reverses old, applies new.
    const edited = await req('PUT', `/transactions/${food.json.transaction.id}`, tokenA, {
      type: 'expense', amount: 1500, category: 'Food', accountId: savings.id,
      merchant: 'Cafe', note: 'Lunch',
    });
    check('edit txn (amount + account change) moves balances',
      edited.status === 200 &&
        (await balanceOf(tokenA, 'Bank')) === 49500 &&
        (await balanceOf(tokenA, 'Savings')) === 8500);
    await req('DELETE', `/transactions/${transport.json.transaction.id}`, tokenA);
    check('delete txn reverses balance (Bank = 50000)', (await balanceOf(tokenA, 'Bank')) === 50000);

    /* ---------------- transfers ---------------- */
    const transfer = await req('POST', '/accounts/transfer', tokenA, {
      fromAccountId: bank.id, toAccountId: cash.id, amount: 5000, note: 'Cash top up',
    });
    check('transfer moves balances (Bank 45000, Cash 5000)',
      transfer.status === 200 && transfer.json.transaction.type === 'transfer' &&
        transfer.json.transaction.category === 'Transfer' &&
        transfer.json.transaction.toAccountName === 'Cash' &&
        (await balanceOf(tokenA, 'Bank')) === 45000 && (await balanceOf(tokenA, 'Cash')) === 5000);
    const afterTransfer = await req('GET', '/transactions', tokenA);
    check('transfer not counted in income/expense totals',
      afterTransfer.json.totals.income === 50000 && afterTransfer.json.totals.expenses === 1500);
    const sameAccount = await req('POST', '/accounts/transfer', tokenA, {
      fromAccountId: bank.id, toAccountId: bank.id, amount: 100,
    });
    const tooMuch = await req('POST', '/accounts/transfer', tokenA, {
      fromAccountId: cash.id, toAccountId: bank.id, amount: 999999,
    });
    check('transfer same account -> 400, over balance -> 400',
      sameAccount.status === 400 && tooMuch.status === 400);
    const editTransfer = await req('PUT', `/transactions/${transfer.json.transaction.id}`, tokenA, {
      type: 'expense', amount: 5000, category: 'Food', accountId: bank.id,
    });
    check('editing a transfer -> 400', editTransfer.status === 400);

    // Deleting a transfer reverses both accounts (isolated pair).
    const tempA = (await req('POST', '/accounts', tokenA, { name: 'TempA', type: 'bank', initialBalance: 1000 })).json.account;
    const tempB = (await req('POST', '/accounts', tokenA, { name: 'TempB', type: 'cash' })).json.account;
    const tempTransfer = await req('POST', '/accounts/transfer', tokenA, {
      fromAccountId: tempA.id, toAccountId: tempB.id, amount: 400,
    });
    await req('DELETE', `/transactions/${tempTransfer.json.transaction.id}`, tokenA);
    check('delete transfer reverses both accounts',
      (await balanceOf(tokenA, 'TempA')) === 1000 && (await balanceOf(tokenA, 'TempB')) === 0);
    await req('DELETE', `/accounts/${tempA.id}`, tokenA);
    await req('DELETE', `/accounts/${tempB.id}`, tokenA);

    /* ---------------- budgets ---------------- */
    const foodBudget = await req('POST', '/budgets', tokenA, { category: 'Food', limit: 2000, period: 'monthly' });
    check('monthly budget progress (spent 1500, 75%, safe)',
      foodBudget.status === 201 && foodBudget.json.budget.spent === 1500 &&
        foodBudget.json.budget.percent === 75 && foodBudget.json.budget.status === 'safe' &&
        foodBudget.json.budget.remaining === 500);
    const weeklyBudget = await req('POST', '/budgets', tokenA, { category: 'Food', limit: 1000, period: 'weekly' });
    check('weekly budget over limit -> status over',
      weeklyBudget.json.budget.spent === 1500 && weeklyBudget.json.budget.status === 'over');
    const overallBudget = await req('POST', '/budgets', tokenA, { category: 'Overall', limit: 10000, period: 'monthly' });
    const budgetsList = await req('GET', '/budgets', tokenA);
    check('Overall budget in list and as overall (all expenses)',
      budgetsList.json.budgets.length === 3 && budgetsList.json.overall?.id === overallBudget.json.budget.id &&
        budgetsList.json.overall.spent === 1500);
    const badBudget = await req('POST', '/budgets', tokenA, { category: 'Food', limit: 0, period: 'monthly' });
    check('budget limit 0 -> 400', badBudget.status === 400 && !!badBudget.json.fields?.limit);
    await req('DELETE', `/budgets/${weeklyBudget.json.budget.id}`, tokenA);
    check('delete budget', (await req('GET', '/budgets', tokenA)).json.budgets.length === 2);

    /* ---------------- goals ---------------- */
    const goal = await req('POST', '/goals', tokenA, {
      name: 'Trip', target: 20000, deadline: iso(daysFromNow(180)), color: '#2fbf9b',
    });
    const goalId = goal.json.goal.id;
    check('create goal', goal.status === 201 && goal.json.goal.saved === 0 && goal.json.goal.percent === 0);
    const contribNoAccount = await req('POST', `/goals/${goalId}/contribute`, tokenA, { amount: 3000 });
    check('contribute without account: saved up, balances unchanged',
      contribNoAccount.json.goal.saved === 3000 && contribNoAccount.json.transaction === null &&
        (await balanceOf(tokenA, 'Cash')) === 5000);
    const contrib = await req('POST', `/goals/${goalId}/contribute`, tokenA, { amount: 2000, accountId: cash.id });
    check('contribute with account: deducts Cash, transfer txn recorded',
      contrib.json.goal.saved === 5000 && contrib.json.goal.percent === 25 &&
        contrib.json.transaction.type === 'transfer' &&
        contrib.json.transaction.category === 'Goal Contribution' &&
        contrib.json.transaction.note === 'Goal: Trip' &&
        (await balanceOf(tokenA, 'Cash')) === 3000);
    const totalsAfterGoal = await req('GET', '/transactions', tokenA);
    check('goal contribution not counted as expense', totalsAfterGoal.json.totals.expenses === 1500);
    await req('DELETE', `/transactions/${contrib.json.transaction.id}`, tokenA);
    const goalAfterDelete = (await req('GET', '/goals', tokenA)).json.goals[0];
    check('deleting contribution txn reverses goal + account',
      goalAfterDelete.saved === 3000 && (await balanceOf(tokenA, 'Cash')) === 5000);
    await req('POST', `/goals/${goalId}/contribute`, tokenA, { amount: 2000, accountId: cash.id });
    const goalEdited = await req('PUT', `/goals/${goalId}`, tokenA, { target: 25000 });
    check('edit goal target (percent/remaining recomputed)',
      goalEdited.json.goal.percent === 20 && goalEdited.json.goal.remaining === 20000);

    /* ---------------- bills ---------------- */
    const electricity = await req('POST', '/bills', tokenA, {
      name: 'Electricity', amount: 4000, dueDate: iso(daysFromNow(1)), recurring: true, category: 'Bills',
    });
    const electricityId = electricity.json.bill.id;
    check('create recurring bill due tomorrow -> due-soon',
      electricity.status === 201 && electricity.json.bill.status === 'due-soon' && electricity.json.bill.paid === false);

    const paid = await req('POST', `/bills/${electricityId}/pay`, tokenA, { accountId: bank.id });
    check('pay bill with account: paid + paidAt + next month copy',
      paid.json.bill.paid === true && !!paid.json.bill.paidAt && paid.json.bill.status === 'paid' &&
        !!paid.json.nextBill && paid.json.nextBill.paid === false &&
        new Date(paid.json.nextBill.dueDate) > daysFromNow(20));
    check('pay bill deducts Bank (41000)', (await balanceOf(tokenA, 'Bank')) === 41000);
    const billTxSearch = await req('GET', '/transactions?search=Electricity', tokenA);
    check('pay bill creates expense txn (category Bills, merchant = bill name)',
      billTxSearch.json.total === 1 && billTxSearch.json.transactions[0].type === 'expense' &&
        billTxSearch.json.transactions[0].category === 'Bills' &&
        billTxSearch.json.transactions[0].merchant === 'Electricity' &&
        billTxSearch.json.totals.expenses === 4000);
    const payAgain = await req('POST', `/bills/${electricityId}/pay`, tokenA, {});
    check('paying an already-paid bill -> 400', payAgain.status === 400);

    const unpaid = await req('POST', `/bills/${electricityId}/unpay`, tokenA, {});
    check('unpay reverses txn + balance, next copy remains',
      unpaid.json.bill.paid === false && unpaid.json.bill.paidAt === null &&
        (await balanceOf(tokenA, 'Bank')) === 45000 &&
        (await req('GET', '/transactions?search=Electricity', tokenA)).json.total === 0 &&
        (await req('GET', '/bills', tokenA)).json.bills.length === 2);

    const paidNoAccount = await req('POST', `/bills/${electricityId}/pay`, tokenA, {});
    check('pay without account: paid, no balance change, no duplicate next copy',
      paidNoAccount.json.bill.paid === true && (await balanceOf(tokenA, 'Bank')) === 45000 &&
        (await req('GET', '/bills', tokenA)).json.bills.length === 2);
    await req('POST', `/bills/${electricityId}/unpay`, tokenA, {});

    const internet = await req('POST', '/bills', tokenA, {
      name: 'Internet', amount: 2000, dueDate: iso(daysFromNow(-1)),
    });
    const rent = await req('POST', '/bills', tokenA, {
      name: 'Rent', amount: 30000, dueDate: iso(daysFromNow(10)),
    });
    const billsList = await req('GET', '/bills', tokenA);
    check('bill statuses overdue/upcoming, sorted by dueDate',
      internet.json.bill.status === 'overdue' && rent.json.bill.status === 'upcoming' &&
        billsList.json.bills[0].name === 'Internet');
    const billEdited = await req('PUT', `/bills/${internet.json.bill.id}`, tokenA, { amount: 2100 });
    check('edit bill amount', billEdited.json.bill.amount === 2100);

    /* ---------------- last-month expense, reports, CSV ---------------- */
    const now = new Date();
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 1000, category: 'Food', accountId: bank.id,
      merchant: 'Grocery', date: iso(lastMonth),
    });
    check('last-month expense deducts Bank (44000), monthly budget unchanged',
      (await balanceOf(tokenA, 'Bank')) === 44000 &&
        (await req('GET', '/budgets', tokenA)).json.budgets
          .find((b: any) => b.category === 'Food').spent === 1500);

    const reports = await req('GET', '/reports?months=6', tokenA);
    const series = reports.json.series;
    check('reports series: 6 months, current + previous correct',
      series.length === 6 &&
        series[5].income === 50000 && series[5].expenses === 1500 && series[5].saved === 48500 &&
        series[4].expenses === 1000 && /^\d{4}-\d{2}$/.test(series[5].month) && !!series[5].label);
    check('reports totals + category breakdown + top merchants',
      reports.json.totals.income === 50000 && reports.json.totals.expenses === 2500 &&
        reports.json.totals.saved === 47500 &&
        reports.json.categories[0].category === 'Food' && reports.json.categories[0].amount === 1500 &&
        reports.json.categories[0].percent === 100 &&
        reports.json.topMerchants[0].name === 'Cafe' && reports.json.topMerchants[0].count === 1);
    check('reports months=0 -> 400', (await req('GET', '/reports?months=0', tokenA)).status === 400);

    const csv = await req('GET', '/reports/export.csv', tokenA);
    check('CSV export: header, rows, transfer account pair, content type',
      csv.status === 200 && csv.text.startsWith('date,type,category,merchant,note,account,amount') &&
        csv.text.includes('Employer') && csv.text.includes('Cafe') &&
        csv.text.includes('Bank -> Cash') && csv.text.includes('Goal Contribution') &&
        (csv.headers.get('content-type') ?? '').includes('text/csv'));
    const csvB = await req('GET', '/reports/export.csv', tokenB);
    check('CSV export is user-scoped (B has no A rows)', !csvB.text.includes('Cafe'));

    // Two more current-month transactions so the health score has the
    // minimum 5 income/expense transactions in the last 90 days
    // (Bank 44000 + 2000 - 500 = 45500 from here on).
    await req('POST', '/transactions', tokenA, {
      type: 'income', amount: 2000, category: 'Freelance', accountId: bank.id, merchant: 'Client',
    });
    await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 500, category: 'Transport', accountId: bank.id, merchant: 'Metro',
    });

    /* ---------------- insights + dashboard ---------------- */
    const insights = await req('GET', '/insights', tokenA);
    check('health ready with score + components',
      insights.json.health.state === 'ready' &&
        typeof insights.json.health.score === 'number' &&
        insights.json.health.score >= 0 && insights.json.health.score <= 100 &&
        ['savingsRate', 'budgetControl', 'billsOnTime', 'impulseSpending']
          .every((k) => typeof insights.json.health.components[k].score === 'number' &&
            typeof insights.json.health.components[k].detail === 'string'));
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    check('heatmap: 84 days, today total = 2000',
      insights.json.heatmap.length === 84 &&
        insights.json.heatmap[83].date === todayKey && insights.json.heatmap[83].total === 2000);
    check('insights totals (90 days) + insight cards',
      insights.json.totals.income === 52000 && insights.json.totals.expenses === 3000 &&
        insights.json.insights.length > 0 &&
        insights.json.insights.every((i: any) => ['good', 'warn', 'info'].includes(i.tone)));

    const dashboard = await req('GET', '/dashboard', tokenA);
    check('dashboard totals + month + accounts',
      dashboard.json.totalBalance === 57000 &&
        dashboard.json.month.income === 52000 && dashboard.json.month.expenses === 2000 &&
        dashboard.json.month.saved === 50000 && dashboard.json.accounts.length === 5);
    check('dashboard recent/budget/goals/bills/health/breakdown',
      dashboard.json.recentTransactions.length === 5 &&
        dashboard.json.budget?.category === 'Overall' &&
        dashboard.json.goals[0].name === 'Trip' && dashboard.json.goals[0].saved === 5000 &&
        dashboard.json.upcomingBills[0].name === 'Internet' &&
        dashboard.json.health.state === 'ready' &&
        dashboard.json.categoryBreakdown[0].category === 'Food' &&
        dashboard.json.categoryBreakdown[0].color === '#e85d04');

    /* ---------------- settings ---------------- */
    const settings = await req('GET', '/settings', tokenA);
    check('settings defaults (light theme, notifications)',
      settings.json.settings.theme === 'light' &&
        settings.json.settings.notifications.billReminders === true &&
        settings.json.settings.notifications.weeklySummary === false &&
        settings.json.settings.email === 'a.step4@example.com');
    const patched = await req('PATCH', '/settings', tokenA, {
      name: 'User A Updated', currency: 'USD', theme: 'dark',
      notifications: { weeklySummary: true },
    });
    const settingsAfter = await req('GET', '/settings', tokenA);
    check('settings PATCH persists, untouched notification kept',
      patched.json.settings.theme === 'dark' &&
        settingsAfter.json.settings.name === 'User A Updated' &&
        settingsAfter.json.settings.currency === 'USD' &&
        settingsAfter.json.settings.notifications.weeklySummary === true &&
        settingsAfter.json.settings.notifications.billReminders === true);
    check('invalid theme -> 400 with fields',
      (await req('PATCH', '/settings', tokenA, { theme: 'blue' })).status === 400);

    /* ---------------- account update/delete guards ---------------- */
    const renamed = await req('PUT', `/accounts/${savings.id}`, tokenA, { name: 'Savings Plus', color: '#12805c' });
    check('update account name/color', renamed.json.account.name === 'Savings Plus');
    const deleteBank = await req('DELETE', `/accounts/${bank.id}`, tokenA);
    check('delete account with transactions -> 409', deleteBank.status === 409);

    /* ---------------- isolation: B vs A ---------------- */
    const accountsB = await req('GET', '/accounts', tokenB);
    const bankB = accountsB.json.accounts.find((a: any) => a.name === 'Bank');
    check('B cannot list A accounts (own 4, total 0)',
      accountsB.json.accounts.length === 4 && accountsB.json.totalBalance === 0 &&
        !accountsB.json.accounts.some((a: any) => a.name === 'Savings Plus'));
    check('B transactions empty, categories have no A custom category',
      (await req('GET', '/transactions', tokenB)).json.total === 0 &&
        !(await req('GET', '/categories', tokenB)).json.categories.some((c: any) => c.name === 'Pets'));
    const dashboardB = await req('GET', '/dashboard', tokenB);
    check('B dashboard empty + health not-enough-data',
      dashboardB.json.totalBalance === 0 && dashboardB.json.recentTransactions.length === 0 &&
        dashboardB.json.goals.length === 0 && dashboardB.json.month.income === 0 &&
        dashboardB.json.health.state === 'not-enough-data' && dashboardB.json.health.score === null);
    const insightsB = await req('GET', '/insights', tokenB);
    check('B insights not-enough-data, heatmap zeros',
      insightsB.json.health.state === 'not-enough-data' && insightsB.json.health.score === null &&
        insightsB.json.heatmap.length === 84 &&
        insightsB.json.heatmap.every((d: any) => d.total === 0));

    const foodTxId = food.json.transaction.id;
    const budgetId = foodBudget.json.budget.id;
    const billId = internet.json.bill.id;
    const isolationAttempts = await Promise.all([
      req('PUT', `/accounts/${bank.id}`, tokenB, { name: 'Hacked' }),
      req('DELETE', `/accounts/${bank.id}`, tokenB),
      req('PUT', `/transactions/${foodTxId}`, tokenB, {
        type: 'expense', amount: 1, category: 'Food', accountId: bankB.id,
      }),
      req('DELETE', `/transactions/${foodTxId}`, tokenB),
      req('PUT', `/budgets/${budgetId}`, tokenB, { limit: 1 }),
      req('DELETE', `/budgets/${budgetId}`, tokenB),
      req('PUT', `/goals/${goalId}`, tokenB, { target: 1 }),
      req('DELETE', `/goals/${goalId}`, tokenB),
      req('POST', `/goals/${goalId}/contribute`, tokenB, { amount: 100 }),
      req('PUT', `/bills/${billId}`, tokenB, { amount: 1 }),
      req('DELETE', `/bills/${billId}`, tokenB),
      req('POST', `/bills/${billId}/pay`, tokenB, {}),
      req('POST', `/bills/${billId}/unpay`, tokenB, {}),
      req('POST', '/accounts/transfer', tokenB, {
        fromAccountId: bank.id, toAccountId: bankB.id, amount: 100,
      }),
      req('POST', '/transactions', tokenB, {
        type: 'expense', amount: 100, category: 'Food', accountId: bank.id,
      }),
      req('GET', `/transactions?accountId=${bank.id}`, tokenB),
    ]);
    // Note: the last one is a list filter — B simply sees none of A's rows.
    check("B cannot modify/delete/pay/contribute A's records (404)",
      isolationAttempts.slice(0, -1).every((r) => r.status === 404),
      isolationAttempts.map((r) => r.status).join(','));
    check("B filtering by A's accountId sees no transactions",
      isolationAttempts[isolationAttempts.length - 1].json.total === 0);
    check("A data untouched after B attempts",
      (await balanceOf(tokenA, 'Bank')) === 45500 &&
        (await req('GET', '/goals', tokenA)).json.goals[0].saved === 5000);

    // Cross-user references from A's side are also 404.
    const payWithBAccount = await req('POST', `/bills/${billId}/pay`, tokenA, { accountId: bankB.id });
    const contributeWithBAccount = await req('POST', `/goals/${goalId}/contribute`, tokenA, {
      amount: 100, accountId: bankB.id,
    });
    check("A cannot pay/contribute using B's account (404)",
      payWithBAccount.status === 404 && contributeWithBAccount.status === 404 &&
        (await req('GET', '/bills', tokenA)).json.bills
          .find((b: any) => b.id === billId).paid === false);

    // Same custom category name is fine for a different user.
    const petsB = await req('POST', '/categories', tokenB, { name: 'Pets', kind: 'expense' });
    check('B can create own category with same name as A', petsB.status === 201);

    console.log(`[verify] ${passed} passed, ${failed} failed`);
    if (failed > 0) throw new Error(`${failed} Step 4 checks failed`);
    console.log('[verify] PASS');
  } finally {
    server.close();
    await disconnectDb();
    await mongod.stop();
    rmSync(dbPath, { recursive: true, force: true });
  }
}

main().catch((err: Error) => {
  console.error(`[verify] FAIL (${err.name}): ${err.message}`);
  process.exit(1);
});
