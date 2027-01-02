/**
 * Local verification only (npm run test:features): in-memory MongoDB +
 * real Express app. Covers calendar, CSV import, notifications,
 * category CRUD, amount-range filters, topbar period and global
 * search. Never touches Atlas.
 */
import { mkdirSync } from 'fs';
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

let passed = 0; let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`[verify] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (ok) passed += 1; else failed += 1;
}

async function main(): Promise<void> {
  const dbPath = join(__dirname, '..', '.tmp-mongo-verify-features');
  mkdirSync(dbPath, { recursive: true });
  const mongod = await MongoMemoryServer.create({ instance: { dbPath } });
  const server = createApp().listen(0);
  try {
    await connectDb(mongod.getUri('fintrack'));
    await Promise.all([User.init(), Account.init(), Category.init(), Transaction.init(), Budget.init(), Goal.init(), Bill.init()]);
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}/api`;
    const req = async (method: string, path: string, token?: string, body?: unknown) => {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const json: any = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    const a = await req('POST', '/auth/signup', undefined, { name: 'Feat A', email: 'a.feat@example.com', password: 'password-a-123' });
    const b = await req('POST', '/auth/signup', undefined, { name: 'Feat B', email: 'b.feat@example.com', password: 'password-b-123' });
    const tokenA = a.json.token; const tokenB = b.json.token;
    check('two users signed up', a.status === 201 && b.status === 201);

    const unauth = await Promise.all([req('GET', '/calendar'), req('GET', '/notifications'), req('POST', '/transactions/import', undefined, { rows: [] })]);
    check('new routes require auth (401)', unauth.every((r) => r.status === 401));

    const accounts = (await req('GET', '/accounts', tokenA)).json.accounts;
    const bank = accounts.find((x: any) => x.name === 'Bank');
    const today = new Date();
    const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    await req('POST', '/transactions', tokenA, { type: 'income', amount: 100000, category: 'Salary', accountId: bank.id, date: today.toISOString() });
    await req('POST', '/transactions', tokenA, { type: 'expense', amount: 3000, category: 'Food', accountId: bank.id, merchant: 'Cafe', date: today.toISOString() });

    /* Calendar */
    const cal = await req('GET', `/calendar?month=${month}`, tokenA);
    check('calendar month summary', cal.status === 200 && cal.json.summary.income === 100000 && cal.json.summary.expenses === 3000);
    check('calendar day totals', cal.json.days.length === 1 && cal.json.days[0].count === 2);
    check('calendar invalid month -> 400', (await req('GET', '/calendar?month=2027-13', tokenA)).status === 400);
    const calB = await req('GET', `/calendar?month=${month}`, tokenB);
    check('calendar is user-scoped', calB.json.summary.income === 0 && calB.json.days.length === 0);

    /* Amount-range filter */
    const ranged = await req('GET', '/transactions?minAmount=2000&maxAmount=5000', tokenA);
    check('amount range filter', ranged.json.total === 1 && ranged.json.transactions[0].amount === 3000);

    /* Category CRUD */
    const cat = await req('POST', '/categories', tokenA, { name: 'Pets', kind: 'expense', color: '#9b5de5', icon: 'heart' });
    check('create category with icon', cat.status === 201 && cat.json.category.icon === 'heart' && cat.json.category.isCustom === true);
    const catId = cat.json.category.id;
    const edited = await req('PUT', `/categories/${catId}`, tokenA, { name: 'Pet Care', color: '#e64980', icon: 'gift' });
    check('edit own category', edited.status === 200 && edited.json.category.name === 'Pet Care');
    const defaults = (await req('GET', '/categories', tokenA)).json.categories.filter((c: any) => c.isDefault);
    check('default category cannot be edited (404)', (await req('PUT', `/categories/${defaults[0].id}`, tokenA, { name: 'Hacked' })).status === 404);
    check('other user cannot edit category (404)', (await req('PUT', `/categories/${catId}`, tokenB, { name: 'Hacked' })).status === 404);
    check('delete own category', (await req('DELETE', `/categories/${catId}`, tokenA)).status === 200);

    /* CSV import */
    const rows = [
      { date: today.toISOString().slice(0, 10), title: 'Groceries', amount: 2500, type: 'expense', category: 'Food', account: 'Cash' },
      { date: today.toISOString().slice(0, 10), title: 'Groceries', amount: 2500, type: 'expense', category: 'Food', account: 'Cash' },
      { date: today.toISOString().slice(0, 10), title: 'Side work', amount: 20000, type: 'income', category: 'Consulting', account: 'Bank' },
      { date: 'not-a-date', title: 'Broken', amount: 100, type: 'expense', category: 'Food', account: 'Cash' },
      { date: today.toISOString().slice(0, 10), title: 'Nowhere', amount: 100, type: 'expense', category: 'Food', account: 'Vault' },
    ];
    const imp = await req('POST', '/transactions/import', tokenA, { rows });
    check('import: 2 imported, 1 duplicate, 2 errors', imp.status === 201 && imp.json.imported === 2 && imp.json.duplicates === 1 && imp.json.errors.length === 2, JSON.stringify(imp.json));
    const after = (await req('GET', '/accounts', tokenA)).json.accounts;
    check('import updates balances', after.find((x: any) => x.name === 'Cash').balance === -2500
      && after.find((x: any) => x.name === 'Bank').balance === 117000);
    const cats = (await req('GET', '/categories', tokenA)).json.categories;
    check('import creates new category', cats.some((c: any) => c.name === 'Consulting' && c.isCustom));
    const again = await req('POST', '/transactions/import', tokenA, { rows: [rows[0], rows[2]] });
    check('re-import is duplicate-safe', again.json.imported === 0 && again.json.duplicates === 2);
    check('import over 500 rows -> 400', (await req('POST', '/transactions/import', tokenA, { rows: Array(501).fill(rows[0]) })).status === 400);

    /* Notifications: budget warning, bill due, goal milestone, low balance */
    await req('POST', '/budgets', tokenA, { category: 'Food', limit: 6000, period: 'monthly' });
    await req('POST', '/bills', tokenA, { name: 'Electricity', amount: 8000, dueDate: new Date(Date.now() + 86400000).toISOString() });
    const goal = await req('POST', '/goals', tokenA, { name: 'Umrah', target: 100000 });
    await req('POST', `/goals/${goal.json.goal.id}/contribute`, tokenA, { amount: 60000 });
    const notices = await req('GET', '/notifications', tokenA);
    const kinds = notices.json.notifications.map((n: any) => n.kind);
    check('notifications generated (budget/bill/goal/balance)',
      ['budget', 'bill', 'goal', 'balance'].every((k) => kinds.includes(k)), kinds.join(','));
    check('unread count matches', notices.json.unread === notices.json.notifications.length && notices.json.unread > 0);
    const firstKey = notices.json.notifications[0].key;
    await req('POST', '/notifications/read', tokenA, { keys: [firstKey] });
    const afterRead = await req('GET', '/notifications', tokenA);
    check('mark read persists', afterRead.json.notifications.find((n: any) => n.key === firstKey)?.read === true
      && afterRead.json.unread === notices.json.unread - 1);
    await req('POST', '/notifications/dismiss', tokenA, { keys: [firstKey] });
    const afterDismiss = await req('GET', '/notifications', tokenA);
    check('dismiss persists', !afterDismiss.json.notifications.some((n: any) => n.key === firstKey));
    const noticesB = await req('GET', '/notifications', tokenB);
    check('notifications are user-scoped', noticesB.json.notifications.length === 0);


    /* Topbar period: dashboard + reports follow the selected range */
    const lastMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 15);
    await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 4000, category: 'Food', accountId: bank.id,
      merchant: 'OldCafe', date: lastMonthDate.toISOString(),
    });
    const dashThis = await req('GET', '/dashboard?period=this-month', tokenA);
    check('dashboard this-month period totals',
      dashThis.json.period.id === 'this-month' && dashThis.json.month.income === 120000
        && dashThis.json.month.expenses === 5500, JSON.stringify(dashThis.json.month));
    const dashLast = await req('GET', '/dashboard?period=last-month', tokenA);
    check('dashboard last-month period totals + donut + recent',
      dashLast.json.period.label === 'Last Month' && dashLast.json.month.income === 0
        && dashLast.json.month.expenses === 4000
        && dashLast.json.categoryBreakdown[0]?.category === 'Food'
        && dashLast.json.categoryBreakdown[0]?.amount === 4000
        && dashLast.json.recentTransactions.length === 1
        && dashLast.json.recentTransactions[0].merchant === 'OldCafe');
    const dash6 = await req('GET', '/dashboard?period=last-6-months', tokenA);
    check('dashboard last-6-months includes last month',
      dash6.json.month.expenses === 9500 && dash6.json.period.seriesMonths === 6);
    const dashYear = await req('GET', '/dashboard?period=this-year', tokenA);
    check('dashboard this-year period totals',
      dashYear.json.month.income === 120000
        && dashYear.json.month.expenses === (today.getMonth() === 0 ? 5500 : 9500)
        && dashYear.json.period.seriesMonths === today.getMonth() + 1);
    check('dashboard invalid period -> 400',
      (await req('GET', '/dashboard?period=forever', tokenA)).status === 400);
    const dashB = await req('GET', '/dashboard?period=last-month', tokenB);
    check('dashboard period is user-scoped', dashB.json.month.expenses === 0);

    const repLast = await req('GET', '/reports?period=last-month', tokenA);
    check('reports last-month series + categories + merchants',
      repLast.json.period.id === 'last-month' && repLast.json.series.length === 1
        && repLast.json.series[0].expenses === 4000
        && repLast.json.categories[0]?.amount === 4000
        && repLast.json.topMerchants[0]?.name === 'OldCafe', JSON.stringify(repLast.json.totals));
    const repYear = await req('GET', '/reports?period=this-year', tokenA);
    check('reports this-year series covers Jan..now',
      repYear.json.series.length === today.getMonth() + 1
        && repYear.json.totals.income === 120000);
    check('reports invalid period -> 400',
      (await req('GET', '/reports?period=forever', tokenA)).status === 400);

    /* Global topbar search */
    check('search requires auth (401)', (await req('GET', '/search?q=cafe')).status === 401);
    const searchCafe = await req('GET', '/search?q=cafe', tokenA);
    check('search finds transactions by merchant',
      searchCafe.json.transactions.length === 2
        && searchCafe.json.transactions.every((t: any) => /cafe/i.test(t.merchant)));
    const searchGoal = await req('GET', '/search?q=umrah', tokenA);
    check('search finds goals', searchGoal.json.goals.length === 1 && searchGoal.json.goals[0].name === 'Umrah');
    const searchAccount = await req('GET', '/search?q=bank', tokenA);
    check('search finds accounts', searchAccount.json.accounts.some((x: any) => x.name === 'Bank'));
    const searchCategory = await req('GET', '/search?q=food', tokenA);
    check('search finds categories', searchCategory.json.categories.some((x: any) => x.name === 'Food'));
    const searchShort = await req('GET', '/search?q=x', tokenA);
    check('search under 2 chars returns empty groups',
      searchShort.json.transactions.length === 0 && searchShort.json.accounts.length === 0
        && searchShort.json.goals.length === 0 && searchShort.json.categories.length === 0);
    const searchB = await req('GET', '/search?q=cafe', tokenB);
    check('search is user-scoped',
      searchB.json.transactions.length === 0 && searchB.json.goals.length === 0);
    const searchRegex = await req('GET', '/search?q=' + encodeURIComponent('.*'), tokenA);
    check('search treats query as plain text (no regex injection)',
      searchRegex.json.transactions.length === 0 && searchRegex.json.accounts.length === 0);

    console.log(`\n[verify] features: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    server.close();
    await disconnectDb().catch(() => {});
    await mongod.stop().catch(() => {});
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
