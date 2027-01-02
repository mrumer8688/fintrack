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
import { clearGeminiModelCache, rankGeminiModels } from '../src/lib/copilot';

let passed = 0; let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`[verify] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (ok) passed += 1; else failed += 1;
}

async function main(): Promise<void> {
  // Start with NO key configured, whatever the shell/.env says.
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  delete process.env.GROQ_API_KEY;
  delete process.env.GROQ_MODEL;

  // Mock Gemini: captures the request, replies like generateContent.
  let mockMode: 'ok' | 'error' | 'empty' | 'model404' | 'keyInvalid' | 'quota' | 'overloadedOnce' | 'v1betaBad' | 'geminiDownGroqOk' | 'slow' | 'discovered404' = 'ok';
  let discoveryMode: 'ok' | 'down' = 'ok';
  let discoveryCalls = 0;
  let discoveryAuth = '';
  let failModel = '';
  const gen = ['generateContent'];
  const defaultModelList = [
    { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/imagen-4.0-generate-001', supportedGenerationMethods: gen },
    { name: 'models/gemini-2.5-pro', supportedGenerationMethods: gen },
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: gen },
    { name: 'models/gemini-2.0-flash', supportedGenerationMethods: gen },
    { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: gen },
    { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: gen },
  ];
  let mockModelList: unknown[] = defaultModelList;
  const calledUrls: string[] = [];
  let groqBody: any = null;
  let groqAuth = '';
  const calledModels: string[] = [];
  let lastUrl = '';
  let lastHeaders: Record<string, unknown> = {};
  let lastBody: any = null;
  const mock = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      // Model discovery: GET /v1beta/models (not :generateContent).
      if (req.method === 'GET' && (req.url ?? '').startsWith('/v1beta/models')) {
        discoveryCalls += 1;
        discoveryAuth = String(req.headers['x-goog-api-key'] ?? '');
        res.setHeader('Content-Type', 'application/json');
        if (discoveryMode === 'down' || mockMode === 'geminiDownGroqOk') {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: { status: 'INTERNAL', message: 'mock discovery down' } }));
        } else if (mockMode === 'keyInvalid') {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: { status: 'PERMISSION_DENIED', message: 'API key not valid. Please pass a valid API key. test-key-not-real' } }));
        } else if (mockMode === 'v1betaBad') {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: { status: 'INVALID_ARGUMENT', message: 'bad request shape' } }));
        } else {
          res.end(JSON.stringify({ models: mockModelList }));
        }
        return;
      }
      lastUrl = req.url ?? '';
      calledUrls.push(lastUrl);
      lastHeaders = req.headers;
      lastBody = JSON.parse(raw || '{}');
      if ((req.url ?? '').includes('/chat/completions')) {
        groqBody = lastBody;
        groqAuth = String(req.headers.authorization ?? '');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message: { content: 'Groq answer: Food was your top category.' } }] }));
        return;
      }
      if (mockMode === 'slow') {
        // Provider hangs: server must abort and still return JSON fast.
        setTimeout(() => { try { res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'too late' }] } }] })); } catch { /* aborted */ } }, 5000);
        const mm = /models\/([^:]+):generateContent/.exec(req.url ?? '');
        calledModels.push(mm ? decodeURIComponent(mm[1]) : '');
        return;
      }
      const modelMatch = /models\/([^:]+):generateContent/.exec(req.url ?? '');
      const calledModel = modelMatch ? decodeURIComponent(modelMatch[1]) : '';
      calledModels.push(calledModel);
      res.setHeader('Content-Type', 'application/json');
      if (mockMode === 'v1betaBad' && (req.url ?? '').startsWith('/v1beta/')) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: { status: 'INVALID_ARGUMENT', message: 'bad request shape' } }));
      } else if (mockMode === 'geminiDownGroqOk') {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: { status: 'INTERNAL', message: 'mock gemini down' } }));
      } else if (mockMode === 'discovered404' && calledModel === failModel) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: { status: 'NOT_FOUND', message: `models/${failModel} is not found for API version v1beta` } }));
      } else if (mockMode === 'model404' && calledModel === 'gemini-2.5-flash-lite') {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'models/gemini-2.5-flash-lite is not found for API version v1beta' } }));
      } else if (mockMode === 'keyInvalid') {
        res.statusCode = 403;
        res.end(JSON.stringify({ error: { status: 'PERMISSION_DENIED', message: 'API key not valid. Please pass a valid API key. test-key-not-real' } }));
      } else if (mockMode === 'quota') {
        res.statusCode = 429;
        res.end(JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } }));
      } else if (mockMode === 'overloadedOnce' && calledModel === 'gemini-2.5-flash-lite') {
        res.statusCode = 503;
        res.end(JSON.stringify({ error: { status: 'UNAVAILABLE', message: 'model overloaded' } }));
      } else if (mockMode === 'error') {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: { status: 'INTERNAL', message: 'mock provider failure' } }));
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
    check('provider not called without key', lastBody === null && discoveryCalls === 0);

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
    check('discovered model reported (lite first)', ok.json.model === 'gemini-2.5-flash-lite');
    check('model discovery called once with key header', discoveryCalls === 1 && discoveryAuth === 'test-key-not-real');
    check('called generateContent for default model', lastUrl === '/v1beta/models/gemini-2.5-flash-lite:generateContent', lastUrl);
    check('key sent as header, not in URL', lastHeaders['x-goog-api-key'] === 'test-key-not-real' && !lastUrl.includes('test-key'));
    const promptText = JSON.stringify(lastBody);
    check('system prompt grounds answers', promptText.includes('Answer ONLY from the user financial summary'));
    check('summary contains user income', promptText.includes('100000'));
    check('summary contains category + merchant', promptText.includes('Food') && promptText.includes('Cafe Aroma'));
    check('summary contains budget, goal, bill', promptText.includes('Umrah') && promptText.includes('Electricity'));
    check('minimal payload: single user content', lastBody.contents.length === 1 && lastBody.contents[0].role === 'user' && lastBody.contents[0].parts.length === 1);
    check('history included as transcript text', promptText.includes('User: Hello') && promptText.includes('Copilot: Hello! Ask me anything.'));
    check('no systemInstruction/generationConfig fields', !('systemInstruction' in lastBody) && !('generationConfig' in lastBody));
    check('question forwarded', promptText.includes('Where did most of my money go?'));

    /* User scope: B's summary has none of A's data */
    const okB = await req('POST', '/copilot', tokenB, { message: 'How much did I spend?' });
    const promptB = JSON.stringify(lastBody);
    check('user B gets an answer', okB.status === 200);
    check('user B summary excludes A data', !promptB.includes('Cafe Aroma') && !promptB.includes('Umrah') && !promptB.includes('100000'));
    check('discovered model list cached (no second list call)', discoveryCalls === 1);

    /* Provider failures -> friendly 502, no provider detail leaked */
    mockMode = 'error';
    const providerError = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('provider error -> 502 friendly', providerError.status === 502 && providerError.json.code === 'AI_UNAVAILABLE');
check('provider detail not leaked', !JSON.stringify(providerError.json).includes('mock provider failure'));
    check('safe diagnostics surfaced (status + enum)', providerError.json.httpStatus === 500 && providerError.json.providerStatus === 'INTERNAL' && providerError.json.message.includes('error 500 INTERNAL'));
    mockMode = 'empty';
    check('empty provider answer -> 502', (await req('POST', '/copilot', tokenA, { message: 'Hi?' })).status === 502);
    mockMode = 'ok';

    /* Fallback: first model 404 -> next model answers */
    mockMode = 'model404'; calledModels.length = 0;
    const fallback = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('model 404 falls back to next discovered model', fallback.status === 200 && fallback.json.model === 'gemini-2.5-flash', calledModels.join(','));
    check('fallback tried discovered models in ranked order', calledModels.join(',') === 'gemini-2.5-flash-lite,gemini-2.5-flash');

    /* Fallback: first model overloaded 503 -> next model answers */
    mockMode = 'overloadedOnce'; calledModels.length = 0;
    const overloaded = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('model 503 falls back to next model', overloaded.status === 200 && overloaded.json.model === 'gemini-2.5-flash');

    /* Invalid key: caught at discovery, distinct code, no masking */
    clearGeminiModelCache();
    mockMode = 'keyInvalid'; calledModels.length = 0;
    const badKey = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('invalid key -> AI_KEY_INVALID', badKey.status === 502 && badKey.json.code === 'AI_KEY_INVALID');
    check('invalid key tries no generateContent models', calledModels.length === 0);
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
check('single-turn minimal payload with history', merged.status === 200 && lastBody.contents.length === 1);
    check('prompt keeps hello + question + grounding', JSON.stringify(lastBody).includes('hello') && JSON.stringify(lastBody).includes('Why did my expenses increase') && JSON.stringify(lastBody).includes('Answer ONLY from'));

    /* 400 on discovery + every model -> hardcoded chain, at most 3 attempts */
    clearGeminiModelCache();
    mockMode = 'v1betaBad'; calledUrls.length = 0; calledModels.length = 0;
    const badAll = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('all models 400 -> 502 JSON (never hangs)', badAll.status === 502 && Boolean(badAll.json.code) && badAll.json.httpStatus === 400, JSON.stringify(badAll.json));
    check('attempts capped at 3', calledModels.length === 3, calledModels.join(','));
    mockMode = 'ok';

    /* Slow/hanging provider -> deadline aborts, JSON error, bounded time */
    process.env.COPILOT_DEADLINE_MS = '900';
    process.env.COPILOT_ATTEMPT_MS = '300';
    clearGeminiModelCache();
    mockMode = 'slow'; calledModels.length = 0;
    const slowStart = Date.now();
    const slow = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    const slowMs = Date.now() - slowStart;
    check('slow provider -> 502 JSON within deadline', slow.status === 502 && slow.json.code === 'AI_UNAVAILABLE' && slowMs < 3000, `${slowMs}ms ${JSON.stringify(slow.json)}`);
    check('slow provider attempts bounded', calledModels.length >= 1 && calledModels.length <= 3, calledModels.join(','));
    delete process.env.COPILOT_DEADLINE_MS;
    delete process.env.COPILOT_ATTEMPT_MS;
    mockMode = 'ok';

    /* Client error formatting (pure logic): code/status always shown */
    const { formatCopilotError, isNetworkFailure } = await import('../../client/src/lib/copilot');
    check('network error formatted with code', formatCopilotError({ status: 0 }).includes('error NETWORK') && isNetworkFailure({ status: 0 }));
    check('provider error formatted with status tag', formatCopilotError({ status: 502, code: 'AI_UNAVAILABLE', httpStatus: 503, providerStatus: 'UNAVAILABLE', message: 'The AI service is busy right now. Please try again in a moment.' }).includes('(error 503 UNAVAILABLE)'));
    check('key error formatted with code', formatCopilotError({ status: 502, code: 'AI_KEY_INVALID', message: 'The AI key looks wrong.' }).includes('AI_KEY_INVALID'));

    /* Groq fallback: Gemini down + GROQ_API_KEY set -> Groq answers */
    process.env.GROQ_API_KEY = 'groq-test-key';
    process.env.GROQ_API_BASE_URL = `http://127.0.0.1:${mockPort}/openai/v1`;
    clearGeminiModelCache();
    mockMode = 'geminiDownGroqOk';
    const groq = await req('POST', '/copilot', tokenA, { message: 'Where did most of my money go?' });
    check('groq fallback answers when gemini fails', groq.status === 200 && groq.json.reply.includes('Groq answer'), JSON.stringify(groq.json));
    check('groq model + bearer auth', groq.json.model === 'llama-3.3-70b-versatile' && groqAuth === 'Bearer groq-test-key');
    check('groq payload grounded', JSON.stringify(groqBody).includes('Cafe Aroma') && groqBody.messages[0].role === 'system');
    mockMode = 'ok';

    /* Groq-only configuration (no Gemini key) also works */
    delete process.env.GEMINI_API_KEY;
    const groqOnly = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('groq-only config answers (no 503)', groqOnly.status === 200 && groqOnly.json.reply.includes('Groq answer'));
    delete process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_BASE_URL;
    process.env.GEMINI_API_KEY = 'test-key-not-real';

    /* Ranking: flash-lite > flash > pro, newer first, non-chat excluded */
    check('rankGeminiModels orders and excludes correctly',
      rankGeminiModels([
        'models/gemini-2.5-pro', 'models/gemini-3.5-flash', 'models/gemini-embedding-2',
        'models/gemini-3-flash-lite', 'models/imagen-4.0-generate-001', 'models/gemini-2.5-flash-lite',
        'models/gemini-2.5-flash-preview-tts', 'models/aqa', 'models/gemini-3-pro',
      ]).join(',') === 'gemini-3-flash-lite,gemini-2.5-flash-lite,gemini-3.5-flash,gemini-3-pro,gemini-2.5-pro');

    /* Discovery: key only sees a newer lineup -> top discovered model used */
    clearGeminiModelCache();
    mockModelList = [
      { name: 'models/gemini-3-pro', supportedGenerationMethods: gen },
      { name: 'models/gemini-3.5-flash', supportedGenerationMethods: gen },
      { name: 'models/gemini-embedding-2', supportedGenerationMethods: gen },
      { name: 'models/gemini-3-flash-lite', supportedGenerationMethods: gen },
      { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['embedContent'] },
    ];
    const discoveryBefore = discoveryCalls;
    const discovered = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('discovery picks newest flash-lite the key can call', discovered.status === 200 && discovered.json.model === 'gemini-3-flash-lite', JSON.stringify(discovered.json));
    check('discovery list call made', discoveryCalls === discoveryBefore + 1);
    const discoveredAgain = await req('POST', '/copilot', tokenA, { message: 'Hi again?' });
    check('discovered list served from cache', discoveredAgain.status === 200 && discoveryCalls === discoveryBefore + 1);

    /* 404 on first discovered model -> next discovered model answers */
    mockMode = 'discovered404'; failModel = 'gemini-3-flash-lite'; calledModels.length = 0;
    const discoveredFallback = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('404 on first discovered falls to next discovered', discoveredFallback.status === 200 && discoveredFallback.json.model === 'gemini-3.5-flash', calledModels.join(','));
    mockMode = 'ok'; failModel = '';

    /* Discovery down -> hardcoded fallback chain still answers */
    clearGeminiModelCache();
    discoveryMode = 'down'; calledModels.length = 0;
    const discoveryDown = await req('POST', '/copilot', tokenA, { message: 'Hi?' });
    check('discovery failure falls back to hardcoded chain', discoveryDown.status === 200 && discoveryDown.json.model === 'gemini-2.5-flash-lite', calledModels.join(','));
    discoveryMode = 'ok';
    mockModelList = defaultModelList;
    clearGeminiModelCache();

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
