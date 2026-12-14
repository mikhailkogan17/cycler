// A follow-up resume counts only when the prompt shows up in the session's transcript (GitHub #49).
import assert from 'node:assert';
import { resumeVerified, DELIVERY_WAIT_MS } from '../../poller/poller.mjs';

let fails = 0;
const t = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '\n  ', e.message); } };
const PROMPT = 'New feedback on APL-89 (PR #187) since you last worked it:\n- https://gh/c1\nRead each one.';
const AGENT = { id: 's1', sessionId: 's1-full', cwd: '/repo' };
const entry = (ms = Date.now(), over = {}) => JSON.stringify({
  type: 'user', timestamp: new Date(ms).toISOString(), message: { content: PROMPT.replace(/\n/g, ' ') }, ...over,
}) + '\n';
// A stubbed attach that appends `landed()` to a stubbed transcript.
const stub = (landed, before = '') => {
  let text = before;
  return {
    send: (session) => { text += landed(); return session; },
    read: () => text,
    lookup: () => { throw new Error('unexpected lookup'); },
    waitMs: 30,
    stepMs: 5,
  };
};

await t('the text lands: resolves with the session', async () => {
  assert.strictEqual(await resumeVerified('s1', PROMPT, AGENT, stub(() => entry())), 's1');
});
await t('nothing is appended: rejects, naming the session', async () => {
  await assert.rejects(resumeVerified('s1', PROMPT, AGENT, stub(() => '{"partial')), /session s1 /);
});
await t('only an older identical entry: rejects', async () => {
  await assert.rejects(resumeVerified('s1', PROMPT, AGENT, stub(() => '', entry(Date.now() - 60_000))), /did not reach/);
});
await t('sidechain, meta and assistant entries do not count', async () => {
  const noise = () => entry(undefined, { isSidechain: true }) + entry(undefined, { isMeta: true })
    + entry(undefined, { type: 'assistant' });
  await assert.rejects(resumeVerified('s1', PROMPT, AGENT, stub(noise)), /did not reach/);
});
await t('an agent without sessionId is looked up after the send', async () => {
  const s = stub(() => entry());
  let sent = false;
  let seen;
  await resumeVerified('s1', PROMPT, { id: 's1' }, {
    ...s,
    send: (id) => { sent = true; return s.send(id); },
    lookup: () => { assert.ok(sent); return { sessionId: 's1-full', cwd: '/repo' }; },
    read: (id, agent) => { seen = agent; return s.read(); },
  });
  assert.strictEqual(seen.sessionId, 's1-full');
  assert.strictEqual(seen.cwd, '/repo');
});
await t('the default wait is 60 s', () => assert.strictEqual(DELIVERY_WAIT_MS, 60_000));

if (fails) { console.log(`${fails} failed`); process.exit(1); }
