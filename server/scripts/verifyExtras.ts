/**
 * Local verification only (npm run test:extras): in-memory MongoDB +
 * real Express app. Covers recurring generation/no-duplicates/
 * pause-resume, tags CRUD/filter/search, password-reset email
 * (Resend mock, SMTP mock, unconfigured honesty), PWA manifest/
 * service worker presence, and client PDF report generation.
 * Never touches Atlas or a real mail provider.
 */
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db';
import { createApp } from '../src/app';
import { RecurringRule } from '../src/models/RecurringRule';
import { Transaction } from '../src/models/Transaction';
import { User } from '../src/models/User';
import {
  __setMailTransportForTests,
  mailConfigured,
  sendPasswordResetEmail,
} from '../src/lib/mailer';
// Client PDF builder is pure (Blob only) so it can be verified here.
// @ts-ignore - cross-package import for verification only
import { buildReportPdf } from '../../client/src/lib/pdfReport';

let passed = 0; let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`[verify] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (ok) passed += 1; else failed += 1;
}

async function main(): Promise<void> {
  const dbPath = join(__dirname, '..', '.tmp-mongo-verify-extras');
  mkdirSync(dbPath, { recursive: true });
  const mongod = await MongoMemoryServer.create({ instance: { dbPath } });
  const server = createApp().listen(0);
  const realFetch = globalThis.fetch;
  try {
    await connectDb(mongod.getUri('fintrack'));
    await Promise.all([User.init(), Transaction.init(), RecurringRule.init()]);
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}/api`;
    const req = async (method: string, path: string, token?: string, body?: unknown) => {
      const res = await realFetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const json: any = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    const runId = Date.now().toString(36);
    const a = await req('POST', '/auth/signup', undefined, { name: 'Extra A', email: `a.extra.${runId}@example.com`, password: 'password-a-123' });
    const b = await req('POST', '/auth/signup', undefined, { name: 'Extra B', email: `b.extra.${runId}@example.com`, password: 'password-b-123' });
    const tokenA = a.json.token; const tokenB = b.json.token;
    const bank = (await req('GET', '/accounts', tokenA)).json.accounts.find((x: any) => x.name === 'Bank');
    check('recurring requires auth (401)', (await req('GET', '/recurring')).status === 401);

    /* ---- Recurring: monthly salary starting ~2 months ago ---- */
    const start = new Date(); start.setMonth(start.getMonth() - 2);
    const rule = await req('POST', '/recurring', tokenA, {
      title: 'Monthly salary', type: 'income', amount: 100000, category: 'Salary',
      accountId: bank.id, frequency: 'monthly', startDate: start.toISOString(), tags: ['Work'],
    });
    check('create recurring rule', rule.status === 201 && rule.json.rule.active === true);
    check('due occurrences generated on create (3)', rule.json.generated === 3, String(rule.json.generated));
    const afterCreate = (await req('GET', '/accounts', tokenA)).json.accounts.find((x: any) => x.name === 'Bank');
    check('balances updated by generation', afterCreate.balance === 300000, String(afterCreate.balance));
    const runAgain = await req('POST', '/recurring/run', tokenA, {});
    check('re-run generates no duplicates', runAgain.json.generated === 0);
    const salaryTxs = await req('GET', '/transactions?search=Monthly%20salary&limit=100', tokenA);
    check('exactly 3 salary transactions', salaryTxs.json.total === 3);
    check('generated transactions carry rule tags', salaryTxs.json.transactions.every((t: any) => t.tags.includes('work')));

    /* Weekly expense, pause, resume skips paused period */
    const weekly = await req('POST', '/recurring', tokenA, {
      title: 'Gym', type: 'expense', amount: 1000, category: 'Health',
      accountId: bank.id, frequency: 'weekly', startDate: new Date().toISOString(),
    });
    check('weekly rule generates first occurrence', weekly.json.generated === 1);
    const weeklyId = weekly.json.rule.id;
    const pauseBody = {
      title: 'Gym', type: 'expense', amount: 1000, category: 'Health', accountId: bank.id,
      frequency: 'weekly', startDate: weekly.json.rule.startDate, active: false,
    };
    const paused = await req('PUT', `/recurring/${weeklyId}`, tokenA, pauseBody);
    check('pause rule', paused.json.rule.active === false);
    // Simulate time passing while paused: nextDue far in the past.
    await RecurringRule.updateOne({ _id: weeklyId }, { nextDue: new Date(Date.now() - 30 * 86400000) });
    const pausedRun = await req('POST', '/recurring/run', tokenA, {});
    check('paused rule generates nothing', pausedRun.json.generated === 0);
    const resumed = await req('PUT', `/recurring/${weeklyId}`, tokenA, { ...pauseBody, active: true });
    check('resume skips paused period (next due not in past)',
      new Date(resumed.json.rule.nextDue).getTime() >= Date.now() - 86400000
        && resumed.json.generated === 0,
      resumed.json.rule.nextDue);

    /* Dashboard fetch triggers generation */
    await RecurringRule.create({
      user: a.json.user.id, account: bank.id, title: 'Rent', type: 'expense', amount: 40000,
      category: 'Bills', frequency: 'monthly',
      startDate: new Date(), nextDue: new Date(Date.now() - 3600000), active: true,
    });
    const dash = await req('GET', '/dashboard', tokenA);
    const rentTxs = await req('GET', '/transactions?search=Rent', tokenA);
    check('dashboard fetch generates due rent', dash.status === 200 && rentTxs.json.total === 1);

    /* Ownership + delete keeps transactions */
    check('other user list is empty', (await req('GET', '/recurring', tokenB)).json.rules.length === 0);
    check('other user cannot delete rule (404)',
      (await req('DELETE', `/recurring/${rule.json.rule.id}`, tokenB)).status === 404);
    await req('DELETE', `/recurring/${rule.json.rule.id}`, tokenA);
    const mismatch = await req('POST', '/recurring', tokenA, {
      title: 'House Rent', type: 'income', amount: 50000, category: 'Bills',
      accountId: bank.id, frequency: 'monthly', startDate: new Date().toISOString(),
    });
    check('expense category on income rule rejected (400, no + sign bug)',
      mismatch.status === 400 && Boolean(mismatch.json.fields?.category), String(mismatch.status));
    check('delete rule keeps past transactions',
      (await req('GET', '/transactions?search=Monthly%20salary', tokenA)).json.total === 3);

    /* ---- Tags ---- */
    const tagged = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 2500, category: 'Food', accountId: bank.id,
      merchant: 'Dinner', tags: ['Family', ' family ', 'Weekend'],
    });
    check('tags normalised + deduped', JSON.stringify(tagged.json.transaction.tags) === JSON.stringify(['family', 'weekend']));
    const tagFilter = await req('GET', '/transactions?tag=family', tokenA);
    check('filter by tag', tagFilter.json.total === 1 && tagFilter.json.transactions[0].merchant === 'Dinner');
    const tagSearch = await req('GET', '/transactions?search=weekend', tokenA);
    check('transaction search includes tags', tagSearch.json.total === 1);
    const globalSearch = await req('GET', '/search?q=family', tokenA);
    check('global search includes tags', globalSearch.json.transactions.length === 1);
    const edited = await req('PUT', `/transactions/${tagged.json.transaction.id}`, tokenA, {
      type: 'expense', amount: 2500, category: 'Food', accountId: bank.id,
      merchant: 'Dinner', tags: ['friends'],
    });
    check('edit tags', JSON.stringify(edited.json.transaction.tags) === JSON.stringify(['friends'])
      && (await req('GET', '/transactions?tag=family', tokenA)).json.total === 0);
    check('more than 8 tags rejected', (await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 10, category: 'Food', accountId: bank.id,
      tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'],
    })).status === 400);
    check('invalid tag characters rejected', (await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 10, category: 'Food', accountId: bank.id, tags: ['bad!tag'],
    })).status === 400);
    check('tags are user-scoped', (await req('GET', '/transactions?tag=friends', tokenB)).json.total === 0);

    /* ---- Password reset email ---- */
    delete process.env.RESEND_API_KEY; delete process.env.SMTP_HOST;
    __setMailTransportForTests(null);
    check('unconfigured mailer reports not configured', mailConfigured() === false);
    const devResult = await sendPasswordResetEmail(`a.extra.${runId}@example.com`, 'tok-dev-123');
    check('unconfigured dev falls back to outbox (no fake send)', devResult === 'dev-outbox');

    // Resend mock
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.APP_URL = 'https://fintrack-omega-livid.vercel.app';
    let resendCall: any = null;
    globalThis.fetch = (async (url: any, init: any) => {
      resendCall = { url: String(url), init };
      return { ok: true, status: 200, json: async () => ({ id: 'email_1' }) } as Response;
    }) as typeof fetch;
    const resendResult = await sendPasswordResetEmail(`a.extra.${runId}@example.com`, 'tok-resend-456');
    const resendBody = JSON.parse(resendCall.init.body);
    check('Resend send succeeds via API', resendResult === 'sent'
      && resendCall.url === 'https://api.resend.com/emails'
      && resendCall.init.headers.Authorization === 'Bearer re_test_key');
    check('reset link uses live domain', resendBody.text.includes(
      'https://fintrack-omega-livid.vercel.app/reset-password?token=tok-resend-456'));
    globalThis.fetch = (async () => ({ ok: false, status: 500, json: async () => ({}) } as Response)) as typeof fetch;
    check('Resend failure reported honestly', (await sendPasswordResetEmail(`a.extra.${runId}@example.com`, 'tok-x')) === 'failed');
    globalThis.fetch = realFetch;
    delete process.env.RESEND_API_KEY;

    // SMTP mock transport
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_FROM = 'FinTrack <no-reply@example.com>';
    let smtpMsg: any = null;
    __setMailTransportForTests({ sendMail: async (msg) => { smtpMsg = msg; return { messageId: '1' }; } });
    const smtpResult = await sendPasswordResetEmail(`a.extra.${runId}@example.com`, 'tok-smtp-789');
    check('SMTP send succeeds via transport', smtpResult === 'sent'
      && smtpMsg.to === `a.extra.${runId}@example.com`
      && smtpMsg.text.includes('/reset-password?token=tok-smtp-789'));
    __setMailTransportForTests(null);
    delete process.env.SMTP_HOST; delete process.env.SMTP_FROM; delete process.env.APP_URL;

    /* ---- PWA assets ---- */
    const publicDir = join(__dirname, '..', '..', 'client', 'public');
    const manifest = JSON.parse(readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8'));
    check('PWA manifest: FinTrack standalone + icons',
      manifest.short_name === 'FinTrack' && manifest.display === 'standalone'
        && manifest.start_url === '/app' && manifest.icons.length >= 3
        && manifest.theme_color === '#202634');
    check('PWA icons exist', ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']
      .every((f) => existsSync(join(publicDir, 'icons', f))));
    const sw = readFileSync(join(publicDir, 'sw.js'), 'utf8');
    check('service worker never caches API', sw.includes("url.pathname.startsWith('/api/')")
      && sw.includes('CACHE_VERSION') && sw.includes("request.mode === 'navigate'"));
    const indexHtml = readFileSync(join(__dirname, '..', '..', 'client', 'index.html'), 'utf8');
    check('index.html links manifest + theme colour',
      indexHtml.includes('manifest.webmanifest') && indexHtml.includes('theme-color'));

    /* ---- PDF report ---- */
    const blob = buildReportPdf({
      periodLabel: 'This Month', generatedOn: '2 January 2027', currency: 'PKR',
      totals: { income: 100000, expenses: 45000, saved: 55000 },
      categories: [{ category: 'Food', amount: 20000, percent: 44 }],
      topMerchants: [{ name: 'Bazaar', amount: 15000, count: 3 }],
      budgets: [{ category: 'Food', limit: 25000, spent: 20000, percent: 80, status: 'warning' }],
      goals: [{ name: 'Umrah', target: 500000, saved: 100000, percent: 20 }],
      topTransactions: [{ title: 'Monthly salary', category: 'Salary', date: '1 Jan 2027', amount: 100000, type: 'income' }],
    });
    const pdfText = Buffer.from(await blob.arrayBuffer()).toString('latin1');
    check('PDF report is a valid multi-section PDF',
      pdfText.startsWith('%PDF-1.4') && pdfText.includes('Spending by category')
        && pdfText.includes('Budgets') && pdfText.includes('Savings goals')
        && pdfText.includes('Largest transactions') && pdfText.includes('Rs 100,000')
        && pdfText.trimEnd().endsWith('%%EOF'));

    console.log(`\n[verify] extras: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    globalThis.fetch = realFetch;
    server.close();
    await disconnectDb().catch(() => {});
    await mongod.stop().catch(() => {});
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
