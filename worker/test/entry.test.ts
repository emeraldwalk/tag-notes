import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import { hashToken } from '../src/inbox';
import worker from '../src/index';
import { clearData } from './harness';

beforeEach(clearData);

// The Worker's own entry point, not createApp: a new entry's parse runs after the response, which needs the
// execution context passed through. Without it the parse never started on the live site.
it('parses a new entry in the background through the real entry point', async () => {
  const secret = 'test-ingest-token';
  await env.DB.prepare('INSERT INTO ingest_tokens (id, user_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind('tok-1', 'sub-test', 'Test', await hashToken(secret), new Date().toISOString())
    .run();
  const testEnv = { ...env, IDP_CLIENT_ID: 'tracker-test', IDP_CLIENT_SECRET: 'x', COOKIE_SECRET: 'x'.repeat(32), BUILD_COMMIT: 'test',
    // Workers AI is remote-only: a fake that finds nothing.
    AI: { run: async () => ({ response: '{"items":[]}' }) },
  } as unknown as Env;
  const ctx = createExecutionContext();
  const res = await worker.fetch!(
    new Request('https://tracker.ingles.place/api/ingest/text', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'two eggs' }),
    }) as Parameters<NonNullable<typeof worker.fetch>>[0],
    testEnv,
    ctx,
  );
  expect(res.status).toBeLessThan(300);
  await waitOnExecutionContext(ctx);
  const run = await env.DB.prepare('SELECT status, finished_at FROM parse_runs').first<{ status: string; finished_at: string | null }>();
  expect(run).toMatchObject({ status: 'done', finished_at: expect.any(String) });
});
