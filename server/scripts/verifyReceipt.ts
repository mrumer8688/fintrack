/**
 * Local verification only (npm run test:receipt): in-memory MongoDB +
 * real Express app. Covers receipt photo upload/store/fetch,
 * owner-only access, invalid/oversize rejection, list responses
 * carrying only hasReceipt, replace/remove and delete cleanup.
 * Never touches Atlas.
 */
import { mkdirSync } from 'fs';
import { join } from 'path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db';
import { createApp } from '../src/app';
import { Receipt } from '../src/models/Receipt';
import { Transaction } from '../src/models/Transaction';
import { User } from '../src/models/User';

let passed = 0; let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`[verify] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (ok) passed += 1; else failed += 1;
}

const png1x1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const jpegBytes = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7), Buffer.from([0xff, 0xd9]),
]);
const jpegUrl = `data:image/jpeg;base64,${jpegBytes.toString('base64')}`;
const webpBytes = Buffer.concat([
  Buffer.from('RIFF', 'ascii'), Buffer.from([16, 0, 0, 0]),
  Buffer.from('WEBPVP8 ', 'ascii'), Buffer.alloc(16, 3),
]);
const webpUrl = `data:image/webp;base64,${webpBytes.toString('base64')}`;

async function main(): Promise<void> {
  const dbPath = join(__dirname, '..', '.tmp-mongo-verify-receipt');
  mkdirSync(dbPath, { recursive: true });
  const mongod = await MongoMemoryServer.create({ instance: { dbPath } });
  const server = createApp().listen(0);
  try {
    await connectDb(mongod.getUri('fintrack'));
    await Promise.all([User.init(), Transaction.init(), Receipt.init()]);
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}/api`;
    const req = async (method: string, path: string, token?: string, body?: unknown) => {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const json: any = await res.json().catch(() => ({}));
      return { status: res.status, json, headers: res.headers };
    };
    const reqRaw = async (path: string, token?: string) => {
      const res = await fetch(`${base}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const buf = Buffer.from(await res.arrayBuffer());
      return { status: res.status, buf, headers: res.headers };
    };

    const runId = Date.now().toString(36);
    const a = await req('POST', '/auth/signup', undefined, { name: 'Rec A', email: `a.rec.${runId}@example.com`, password: 'password-a-123' });
    const b = await req('POST', '/auth/signup', undefined, { name: 'Rec B', email: `b.rec.${runId}@example.com`, password: 'password-b-123' });
    const tokenA = a.json.token; const tokenB = b.json.token;
    check('two users signed up', a.status === 201 && b.status === 201);
    const bank = (await req('GET', '/accounts', tokenA)).json.accounts.find((x: any) => x.name === 'Bank');

    /* Create with receipt */
    const created = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 5000, category: 'Shopping', accountId: bank.id,
      merchant: 'Bazaar', receipt: { dataUrl: png1x1 },
    });
    check('create with receipt -> 201 + hasReceipt', created.status === 201 && created.json.transaction.hasReceipt === true);
    const txId = created.json.transaction.id;
    check('create response carries no image data', !JSON.stringify(created.json).includes('base64'));

    const fetched = await reqRaw(`/transactions/${txId}/receipt`, tokenA);
    check('owner can fetch receipt bytes', fetched.status === 200 && fetched.buf.length > 20
      && fetched.headers.get('content-type') === 'image/png');
    check('receipt served private/no-store', (fetched.headers.get('cache-control') ?? '').includes('no-store'));
    check('other user gets 404', (await reqRaw(`/transactions/${txId}/receipt`, tokenB)).status === 404);
    check('unauthenticated gets 401', (await reqRaw(`/transactions/${txId}/receipt`)).status === 401);

    /* List: flag only, no image payload */
    const list = await req('GET', '/transactions', tokenA);
    const row = list.json.transactions.find((t: any) => t.id === txId);
    check('list row has hasReceipt flag', row?.hasReceipt === true);
    check('list carries no image data', !JSON.stringify(list.json).includes('base64')
      && !('receipt' in row) && !('data' in row));

    /* No receipt -> 404 */
    const plain = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 100, category: 'Food', accountId: bank.id,
    });
    check('plain transaction hasReceipt false', plain.json.transaction.hasReceipt === false);
    check('missing receipt -> 404', (await reqRaw(`/transactions/${plain.json.transaction.id}/receipt`, tokenA)).status === 404);

    /* Validation */
    const gif = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 10, category: 'Food', accountId: bank.id,
      receipt: { dataUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' },
    });
    check('gif rejected 400 with receipt field error', gif.status === 400 && Boolean(gif.json.fields?.receipt));
    const fake = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 10, category: 'Food', accountId: bank.id,
      receipt: { dataUrl: `data:image/jpeg;base64,${Buffer.from('not an image at all').toString('base64')}` },
    });
    check('fake jpeg (bad magic bytes) rejected 400', fake.status === 400 && Boolean(fake.json.fields?.receipt));
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2 * 1024 * 1024, 1)]);
    const oversize = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 10, category: 'Food', accountId: bank.id,
      receipt: { dataUrl: `data:image/jpeg;base64,${big.toString('base64')}` },
    });
    check('oversize (>2 MB) rejected 400', oversize.status === 400 && Boolean(oversize.json.fields?.receipt),
      String(oversize.status));
    check('rejected creates stored nothing', (await Receipt.countDocuments({})) === 1
      && (await Transaction.countDocuments({ merchant: '' })) === 1);

    /* Replace via edit (webp), keep on plain edit, then remove */
    const replaced = await req('PUT', `/transactions/${txId}`, tokenA, {
      type: 'expense', amount: 5000, category: 'Shopping', accountId: bank.id,
      merchant: 'Bazaar', receipt: { dataUrl: webpUrl },
    });
    check('edit replaces receipt', replaced.status === 200 && replaced.json.transaction.hasReceipt === true);
    const fetchedWebp = await reqRaw(`/transactions/${txId}/receipt`, tokenA);
    check('replaced receipt served as webp', fetchedWebp.headers.get('content-type') === 'image/webp'
      && fetchedWebp.buf.equals(webpBytes));
    const kept = await req('PUT', `/transactions/${txId}`, tokenA, {
      type: 'expense', amount: 5500, category: 'Shopping', accountId: bank.id, merchant: 'Bazaar',
    });
    check('edit without receipt field keeps it', kept.json.transaction.hasReceipt === true
      && (await reqRaw(`/transactions/${txId}/receipt`, tokenA)).status === 200);
    const jpegEdit = await req('PUT', `/transactions/${txId}`, tokenA, {
      type: 'expense', amount: 5500, category: 'Shopping', accountId: bank.id,
      merchant: 'Bazaar', receipt: { dataUrl: jpegUrl },
    });
    const fetchedJpeg = await reqRaw(`/transactions/${txId}/receipt`, tokenA);
    check('jpeg receipt round-trips', jpegEdit.status === 200
      && fetchedJpeg.headers.get('content-type') === 'image/jpeg' && fetchedJpeg.buf.equals(jpegBytes));
    const removed = await req('PUT', `/transactions/${txId}`, tokenA, {
      type: 'expense', amount: 5500, category: 'Shopping', accountId: bank.id,
      merchant: 'Bazaar', receipt: null,
    });
    check('edit with receipt null removes it', removed.json.transaction.hasReceipt === false
      && (await reqRaw(`/transactions/${txId}/receipt`, tokenA)).status === 404
      && (await Receipt.countDocuments({})) === 0);

    /* Delete transaction deletes receipt */
    const withReceipt = await req('POST', '/transactions', tokenA, {
      type: 'expense', amount: 250, category: 'Food', accountId: bank.id,
      merchant: 'Cafe', receipt: { dataUrl: png1x1 },
    });
    check('second receipt stored', (await Receipt.countDocuments({})) === 1);
    await req('DELETE', `/transactions/${withReceipt.json.transaction.id}`, tokenA);
    check('delete transaction deletes receipt', (await Receipt.countDocuments({})) === 0);

    console.log(`\n[verify] receipt: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    server.close();
    await disconnectDb().catch(() => {});
    await mongod.stop().catch(() => {});
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
