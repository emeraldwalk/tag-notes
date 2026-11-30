import type { Hono } from 'hono';
import { type AppEnv, createApp } from './app';
import { createTrackerAuth } from './auth';
import { pollLibreLinkUp } from './glucose';
import type { LluConfig } from './llu';
import { readParseModels } from './parse/config';
import { type ChatProvider, openAiProvider, workersAiProvider } from './parse/providers';
import type { ParseModel } from './parse/config';

// One app per isolate: the IdP client caches its cookie key and the provider's discovery and keys.
let cached: { key: string; app: Hono<AppEnv> } | undefined;

function appFor(env: Env): Hono<AppEnv> {
  const key = [env.IDP_ISSUER, env.IDP_CLIENT_ID, env.BUILD_COMMIT, env.OWNER_USER_ID, env.HA_INGEST_TOKEN ?? ''].join('|');
  if (cached?.key !== key) {
    const auth = createTrackerAuth({
      issuer: env.IDP_ISSUER,
      clientId: env.IDP_CLIENT_ID,
      clientSecret: env.IDP_CLIENT_SECRET,
      cookieSecret: env.COOKIE_SECRET,
    });
    cached = {
      key,
      app: createApp({
        assets: env.ASSETS,
        auth,
        commit: env.BUILD_COMMIT.slice(0, 7),
        db: env.DB,
        haToken: env.HA_INGEST_TOKEN,
        ownerUserId: env.OWNER_USER_ID,
        timeZone: env.TZ_NAME,
        parse: {
          models: readParseModels(env.PARSE_MODELS),
          defaultModel: env.PARSE_MODEL,
          providerFor: (model) => providerFor(env, model),
        },
      }),
    };
  }
  return cached.app;
}

/** The provider for a parse model; null when its API key secret isn't set. */
function providerFor(env: Env, model: ParseModel): ChatProvider | null {
  if (model.provider === 'workers-ai') return workersAiProvider(env.AI, model);
  const key = model.apiKeySecret ? (env as unknown as Record<string, unknown>)[model.apiKeySecret] : undefined;
  return typeof key === 'string' && key ? openAiProvider(model, key, (input, init) => fetch(input, init)) : null;
}

export function lluConfig(env: Env): LluConfig | null {
  if (!env.LLU_EMAIL || !env.LLU_PASSWORD) return null;
  return { region: env.LLU_REGION, version: env.LLU_VERSION, email: env.LLU_EMAIL, password: env.LLU_PASSWORD };
}

export default {
  // ctx is what lets work outlive the response (a new Inbox entry's parse runs in ctx.waitUntil); without it that
  // work is cut off once the response is sent.
  fetch(request, env, ctx) {
    return appFor(env).fetch(request, env, ctx);
  },
  async scheduled(_controller, env) {
    const result = await pollLibreLinkUp({
      db: env.DB,
      fetch: (input, init) => fetch(input, init),
      config: lluConfig(env),
      ownerUserId: env.OWNER_USER_ID,
    });
    // One line per run for Workers Logs: the outcome only, never the token, email or ids.
    console.log(JSON.stringify({ llu: result }));
  },
} satisfies ExportedHandler<Env>;
