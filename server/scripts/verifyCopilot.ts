/**
 * Local verification only (npm run test:copilot): in-memory MongoDB +
 * real Express app + a local mock Gemini server. No real API key, no
 * Atlas, no network beyond 127.0.0.1.
 */
import { createServer } from 'http';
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
  // Start with NO key configured, whatever the shell/.env says.
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;

  // Mock Gemini: captures the request, replies like generateContent.
  let mockMode: 'ok' | 'error' | 'empty' | 'model404' | 'keyInvalid' | 'quota' | 'overloadedOnce' = 'ok';
  const calledModels: string[] = [];
  let lastUrl = '';
  let lastHeaders: Record<string, unknown> = {};
  let lastBody: any = null;
  const mock = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      lastUrl = req.url ?? '';
      lastHeaders = req.headers;
      lastBody = JSON.parse(raw || '{}');
      const modelMatch = /models\/([^:]+):generateContent/.exec(req.url ?? '');
      const calledModel = modelMatch ? decodeURIComponent(modelMatch[1]) : '';
      calledModels.push(calledModel);
      res.setHeader('Content-Type', 'application/json');
      if (mockMode === 'model404' && calledModel === 'gemini-2.5-flash') {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'models/gemini-2.5-flash is not found for API version v1beta' } }));
      } else if (mockMode === 'keyInvalid') {
        res.statusCode = 403;
        res.end(JSON.stringify({ error: { status: 'PERMISSION_DENIED', message: 'API key not valid. Please pass a valid API key. test-key-not-real' } }));
      } else if (mockMode === 'quota') {
        res.statusCode = 429;
        res.end(JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } }));
      } else if (mockMode === 'overloadedOnce' && calledModel === 'gemini-2.5-flash') {
        res.statusCode = 503;
        res.end(JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'model overloaded' } }));
      } else if (mockMode === 'error') {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: { message: 'mock provider failure' } }));
      } else if (mockMode === 'empty') {
        res.end(JSON.stringify({ candidates: [{ content: { parts: [] } }] }));
      } else {
        res.end(JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'You spent Rs 3,000 on Food this month.' }] } }],
        }));
      }
    });
  });
  await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const mockPort = (mock.address() as { port: number }).port;
  process.env.GEMINI_API_BASE_URL = `http://127.0.0.1:${mockPort}/v1beta`;

  const dbPath = join(__dirname, '..', '.tmp-mongo-verify-copilot');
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

    const a = await req('POST', '/auth/signup', undefined, { name: 'Copilot A', email: 'a.copilot@example.com', password: 'password-a-123' });
    const b = await req('POST', '/auth/signup', undefined, { name: 'Copilot B', email: 'b.copilot@example.com', password: 'password-b-123' });
    const tokenA = a.json.token; const tokenB = b.json.token;
    check('two users signed up', a.status === 201 && b.status === 201);

    /* Auth + validation */
    check('unauthenticated -> 401', (await req('POST', '/copilot', undefined, { message: 'Hi?' })).status === 401);
    check('empty message -> 400', (await req('POST', '/copilot', tokenA, { message: '   ' })).status === 400);
    check('missing message -> 400', (await req('POST', '/copilot', tokenA, {})).status === 400);
    check('overlong message -> 400', (await req('POST', '/copilot', tokenA, { message: 'x'.repeat(1001) })).status === 400);
    check('bad history -> 400', (await req('POST', '/copilot', tokenA, { message: 'Hi?', history: [{ role: 'system', text: 'x' }] })).status === 400);

    /* Missing key: honest 503, no fake answer, provider never called */
    const noKey = await req('POST', '/copilot', tokenA, { message: 'How much did I spend?' });
    check('missing key -> 503 AI_NOT_CONFIGURED', noKey.status === 503 && noKey.json.code === 'AI_NOT_CONFIGURED');
    check('missing key gives no fake reply', !noKey.json.reply);
    check('provider not called without key', lastBody === null);

    /* Seed user A data; user B stays at zero */
    const accounts = (await req('GET', '/accounts', tokenA)).json.accounts;
    const bank = accounts.find((x: any) => x.name === 'Bank');
    const today = new Date().toISOString();
    await req('POST', '/transactions', tokenA, { type: 'income', amount: 100000, category: 'Salary', accountId: bank.id, date: today });
    await req('POST', '/transactions', tokenA, { type: 'expense', amount: 3000, category: 'Food', accountId: bank.id, merchant: 'Cafe Aroma', date: today });
    await req('POST', '/budgets', tokenA, { category: 'Food', limit: 10000, period: 'monthly' });
    await req('POST', '/goals', tokenA, { name: 'Umrah', target: 200000 });
    await req('POST', '/bills', tokenA, { name: 'Electricity', amount: 8000, dueDate: new Date(Date.now() + 86400000).toISOString() });

    /* Configured: success + grounding payload */
    process.env.GEMINI_API_KEY = 'test-key-not-real';
    const ok = await req('POST', '/copilot', tokenA, {
      message: 'Where did most of my money go?',
      history: [{ role: 'user', text: 'Hello' }, { role: 'assistant', text: 'Hello! Ask me anything.' }],
    });
    check('provider success -> 200 reply', ok.status === 200 && ok.json.reply.includes('Rs 3,000'));
    check('default model reported', ok.json.model === 'gemini-2.5-flash');
    check('called generateContent for default model', lastUrl === '/v1beta/models/gemini-2.5-flash:generateContent', lastUrl);
    check('key sent as header, not in URL', lastHeaders['x-goog-api-key'] === 'test-key-not-real' && !lastUrl.includes('test-key'));
    const promptText = JSON.stringify(lastBody);
    check('system prompt grounds answers', promptText.includes('Answer ONLY from the user financial summary'));
    check('summary contains user income', promptText.includes('100000'));
    check('summary contains category + merchant', promptText.includes('Food') && promptText.includes('Cafe Aroma'));
    check('summary contains budget, goal, bill', promptText.includes('Umrah') && promptText.includes('Electricity'));
    check('history forwarded as turns', lastBody.contents.length === 3 && lastBody.contents[1].role === 'model');
    check('question forwarded', promptText.includes('Where did most of my money go?'));

    /* User scope: B's summary has none of A's data */
    const okB = await req('POST', '/copilot', tokenB, { message: 'How much did I spend?' });
    const promptB = JSON.stringify(lastBody);
    check('user B gets an answer', okB.status === 200);
    check('user B summary excludes A data', !promptB.includes('Cafe Aroma') && !promptB.includes('Umrah') && !promptB.includes('100000'));

    /* Provider failures -> friendly 502, no provider detail leaked */
    mockMode = 'error';
    const providerError = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('provider error -> 502 friendly', providerError.status === 502 && providerError.json.code === 'AI_UNAVAILABLE');
    check('provider detail not leaked', !JSON.stringify(providerError.json).includes('mock provider failure'));
    mockMode = 'empty';
    check('empty provider answer -> 502', (await req('POST', '/copilot', tokenA, { message: 'Hi?' })).status === 502);
    mockMode = 'ok';

    /* Fallback: first model 404 -> next model answers */
    mockMode = 'model404'; calledModels.length = 0;
    const fallback = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('model 404 falls back to next model', fallback.status === 200 && fallback.json.model === 'gemini-2.0-flash', calledModels.join(','));
    check('fallback tried models in order', calledModels.join(',') === 'gemini-2.5-flash,gemini-2.0-flash');

    /* Fallback: first model overloaded 503 -> next model answers */
    mockMode = 'overloadedOnce'; calledModels.length = 0;
    const overloaded = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('model 503 falls back to next model', overloaded.status === 200 && overloaded.json.model === 'gemini-2.0-flash');

    /* Invalid key: distinct code, no fallback masking, no key leaked */
    mockMode = 'keyInvalid'; calledModels.length = 0;
    const badKey = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('invalid key -> AI_KEY_INVALID', badKey.status === 502 && badKey.json.code === 'AI_KEY_INVALID');
    check('invalid key does not try other models', calledModels.length === 1);
    check('key not leaked in error', !JSON.stringify(badKey.json).includes('test-key-not-real'));

    /* Quota on every model: distinct code */
    mockMode = 'quota'; calledModels.length = 0;
    const quota = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('quota -> AI_QUOTA_EXCEEDED', quota.status === 502 && quota.json.code === 'AI_QUOTA_EXCEEDED');
    check('quota tried fallback models first', calledModels.length === 3, calledModels.join(','));
    mockMode = 'ok';

    /* History repair: consecutive user turns (failed first ask) merge */
    const merged = await req('POST', '/copilot', tokenA, {
      message: 'Why did my expenses increase this month?',
      history: [{ role: 'user', text: 'hello' }],
    });
    const roles = (lastBody.contents as any[]).map((c) => c.role);
    check('consecutive user history merged, starts with user', merged.status === 200 && roles.join(',') === 'user', roles.join(','));
    check('merged turn keeps hello + question', JSON.stringify(lastBody).includes('hello') && JSON.stringify(lastBody).includes('Why did my expenses increase'));
    check('payload has systemInstruction + generationConfig', !!lastBody.systemInstruction?.parts?.[0]?.text && lastBody.generationConfig?.maxOutputTokens === 1024);
    check('2.5 model disables thinking budget', lastBody.generationConfig?.thinkingConfig?.thinkingBudget === 0);

    /* Model override via env */
    process.env.GEMINI_MODEL = 'gemini-test-model';
    const override = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('GEMINI_MODEL override used', override.json.model === 'gemini-test-model' && lastUrl.includes('gemini-test-model'));
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_API_KEY;

    console.log(`\n[verify] copilot: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    server.close();
    mock.close();
    await disconnectDb().catch(() => {});
    await mongod.stop().catch(() => {});
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
