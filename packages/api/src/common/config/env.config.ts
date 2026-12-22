import { z } from 'zod';

/**
 * Environment contract.
 *
 * Validated once at boot: a missing or malformed variable stops the process
 * immediately instead of surfacing as a confusing runtime failure later. Secrets
 * are length-checked here because a short JWT secret is a real vulnerability,
 * not a configuration preference.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /**
   * The release this server is, shown at the foot of the sidebar. The compose
   * file sets it from TAG: the image tag is what decides which release runs,
   * so the two cannot disagree. Unset in development.
   */
  APP_VERSION: z.string().trim().min(1).max(64).default('dev'),

  API_PORT: z.coerce.number().int().positive().default(3000),
  API_PREFIX: z.string().startsWith('/').default('/api/v1'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),

  DATABASE_URL: z.string().url(),
  /**
   * Connections this instance keeps to PostgreSQL.
   *
   * Sized against concurrent *requests*, not users: a list endpoint runs its
   * page and its count in parallel and so holds two at once. Twenty was
   * measurably too few at the target load — requests spent their time queueing
   * for a connection rather than in the database. Raise it only together with
   * PostgreSQL's own max_connections.
   */
  DATABASE_POOL_MAX: z.coerce.number().int().positive().max(200).default(50),

  /**
   * Where the browser is sent back to after a federated sign-in. The API
   * cannot infer it: the identity provider redirects to the API, and only
   * this says which front end that API belongs to.
   */
  WEB_BASE_URL: z.string().url().default('http://localhost:5173'),

  /**
   * Which proxies in front of the API to believe about the client's address,
   * in Express's own terms: a hop count, or a list of addresses and subnets.
   *
   * Without it, an API behind a reverse proxy sees every request arrive from
   * the proxy: the sign-in limits count the whole organisation as one client
   * and the audit trail records the proxy's address for everyone. Off by
   * default because an API reached directly would then believe whatever
   * X-Forwarded-For a client chose to send. The bundled compose file sets 1,
   * for the one Caddy in front of it.
   */
  TRUST_PROXY: z
    .string()
    .default('false')
    .transform((value) => value.trim())
    .refine((value) => value !== 'true', {
      message:
        'TRUST_PROXY=true would believe any client\'s X-Forwarded-For. Give the number of proxies in front of the API (1 behind the bundled Caddy) or their addresses.',
    })
    .transform((value): boolean | number | string => {
      if (value === '' || value === 'false') return false;
      if (/^\d+$/.test(value)) return Number(value);
      return value;
    }),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  /** Encrypts TOTP seeds at rest — they must be recoverable, so they cannot be hashed. */
  TOTP_ENCRYPTION_KEY: z
    .string()
    .min(32, 'TOTP_ENCRYPTION_KEY must be at least 32 characters'),
  JWT_REFRESH_TTL: z.string().default('7d'),

  /** Wrong attempts at one account from one address before that address is locked out of it. */
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  /**
   * Wrong attempts at one account from all addresses together before it is
   * locked for every address its owner has not signed in from. Well above the
   * per-address limit: a low one would hand strangers the owner's lockout.
   */
  LOGIN_ACCOUNT_MAX_ATTEMPTS: z.coerce.number().int().positive().default(50),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().positive().default(15),

  RATE_LIMIT_GLOBAL_PER_MIN: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_LOGIN_PER_MIN: z.coerce.number().int().positive().default(10),
  /** Failed sign-ins from one address across every username: password spraying. */
  RATE_LIMIT_LOGIN_FAILURES_PER_IP_PER_MIN: z.coerce.number().int().positive().default(20),
  /** Password re-checks inside a session: change password, disable 2FA,
   *  unlock the organisation domain. Counted per account. */
  RATE_LIMIT_REAUTH_PER_MIN: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_INGEST_PER_MIN: z.coerce.number().int().positive().default(100),
  /** A directory sync arrives in bursts an alert feed never does. */
  RATE_LIMIT_SCIM_PER_MIN: z.coerce.number().int().positive().default(600),

  CORRELATION_FANOUT_LIMIT: z.coerce.number().int().positive().default(50),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  if (result.data.JWT_ACCESS_SECRET === result.data.JWT_REFRESH_SECRET) {
    throw new Error(
      'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ — sharing one secret ' +
        'lets an access token be replayed as a refresh token.',
    );
  }

  return result.data;
}
