/**
 * Local verification only (npm run test:auth): in-memory MongoDB +
 * the real Express app over HTTP. Covers signup -> me -> duplicate
 * email -> wrong password -> login -> forgot/reset -> login with the
 * new password. Never touches Atlas, needs no real password.
 */
import { mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db';
import { createApp } from '../src/app';
import { Account } from '../src/models/Account';
import { Category } from '../src/models/Category';
import { User } from '../src/models/User';
import { mailOutbox } from '../src/lib/mailer';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`[verify] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (ok) passed += 1;
  else failed += 1;
}

async function main(): Promise<void> {
  const dbPath = join(__dirname, '..', '.tmp-mongo-verify');
  mkdirSync(dbPath, { recursive: true });
  const mongod = await MongoMemoryServer.create({ instance: { dbPath } });
  const server = createApp().listen(0);
  try {
    await connectDb(mongod.getUri('fintrack'));
    await Promise.all([User.init(), Account.init(), Category.init()]);
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}/api/auth`;
    const post = async (path: string, body: unknown, token?: string) => {
      const res = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      return { status: res.status, json: (await res.json().catch(() => ({}))) as any };
    };

    const email = 'umer.test@example.com';
    const signup = await post('/signup', { name: 'Umer Test', email, password: 'first-password-1' });
    check('signup 201 + token + user, no password leaked',
      signup.status === 201 && !!signup.json.token && signup.json.user?.email === email &&
        signup.json.user?.currency === 'PKR' && !JSON.stringify(signup.json).includes('passwordHash'));

    const accounts = await Account.find({}).lean();
    check('default accounts Bank/Cash/JazzCash/EasyPaisa at 0',
      accounts.length === 4 && accounts.every((a) => a.balance === 0) &&
        ['Bank', 'Cash', 'JazzCash', 'EasyPaisa'].every((n) => accounts.some((a) => a.name === n)),
      accounts.map((a) => a.name).join(','));
    const defaults = await Category.countDocuments({ user: null, isDefault: true });
    check('default categories linked (10)', defaults === 10, String(defaults));

    const meRes = await fetch(`${base}/me`, { headers: { Authorization: `Bearer ${signup.json.token}` } });
    const me = (await meRes.json()) as any;
    check('GET /me with token', meRes.status === 200 && me.user?.email === email);
    const meNoToken = await fetch(`${base}/me`);
    check('GET /me without token -> 401', meNoToken.status === 401);

    const dup = await post('/signup', { name: 'Copy', email, password: 'another-password-2' });
    check('duplicate email -> 409', dup.status === 409);

    const bad = await post('/signup', { name: 'X', email: 'not-an-email', password: 'short' });
    check('validation errors with fields', bad.status === 400 && !!bad.json.fields?.email && !!bad.json.fields?.password);

    const wrong = await post('/login', { email, password: 'wrong-password' });
    const ghost = await post('/login', { email: 'nobody@example.com', password: 'wrong-password' });
    check('wrong password -> 401, same message as unknown email',
      wrong.status === 401 && ghost.status === 401 && wrong.json.message === ghost.json.message);

    const login = await post('/login', { email, password: 'first-password-1' });
    check('login ok', login.status === 200 && !!login.json.token);

    const forgotGhost = await post('/forgot-password', { email: 'nobody@example.com' });
    const forgot = await post('/forgot-password', { email });
    check('forgot: identical generic response, no token in response',
      forgot.status === 200 && forgotGhost.status === 200 &&
        forgot.json.message === forgotGhost.json.message && !JSON.stringify(forgot.json).includes('token'));
    const token = mailOutbox.find((m) => m.to === email)?.resetToken ?? '';
    check('reset email stubbed to dev outbox', token.length >= 32);

    const badReset = await post('/reset-password', { token: 'deadbeef'.repeat(8), password: 'second-password-2' });
    check('invalid reset token -> 400', badReset.status === 400);

    const reset = await post('/reset-password', { token, password: 'second-password-2' });
    check('reset password ok', reset.status === 200);
    const reuse = await post('/reset-password', { token, password: 'third-password-3' });
    check('reset token single-use -> 400', reuse.status === 400);

    const oldLogin = await post('/login', { email, password: 'first-password-1' });
    const newLogin = await post('/login', { email, password: 'second-password-2' });
    check('old password rejected, new password logs in',
      oldLogin.status === 401 && newLogin.status === 200 && !!newLogin.json.token);

    const logout = await post('/logout', {}, newLogin.json.token);
    check('logout ok', logout.status === 200);

    console.log(`[verify] ${passed} passed, ${failed} failed`);
    if (failed > 0) throw new Error(`${failed} auth checks failed`);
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
