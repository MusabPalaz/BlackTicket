/**
 * Prepares an empty, seeded installation for the phase suites.
 *
 *   SEED_ADMIN_PASSWORD=<as seeded> BT_ADMIN_PASS=<new> npx tsx scripts/e2e-setup.ts
 *
 * The suites sign in as five people and expect the organisation domain to be
 * blackticket.local. On a developer's machine those were made by hand once;
 * this makes them from nothing, through the API, so CI can start from an empty
 * database. Not for a real installation: the passwords are in the repository.
 */
import { API, adminAccount, signIn } from './session';

const DOMAIN = 'blackticket.local';

/** Same names and passwords as the ACCOUNTS tables in the suites. */
const PEOPLE = [
  ['soclead1', 'quartz-harbor-lantern-72', 'SOC_LEAD'],
  ['analyst1', 'meadow-copper-signal-31', 'ANALYST'],
  ['analyst2', 'gravel-ribbon-tundra-59', 'ANALYST'],
  ['viewer1', 'cinder-plateau-mango-25', 'READ_ONLY'],
] as const;

async function send(method: string, path: string, token: string, body: unknown): Promise<void> {
  const response = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${path}: HTTP ${response.status} ${await response.text()}`);
  }
}

async function tokenFor(username: string, password: string): Promise<string> {
  const { status, body } = await signIn(username, password);
  if (!body?.accessToken) {
    throw new Error(`cannot sign in as ${username}: ${body?.message ?? `HTTP ${status}`}`);
  }
  return body.accessToken;
}

/** Every new account has to replace the password it was given before anything else. */
async function settle(username: string, given: string, password: string): Promise<string> {
  await send('POST', '/auth/change-password', await tokenFor(username, given), {
    currentPassword: given,
    newPassword: password,
  });
  return tokenFor(username, password);
}

async function main(): Promise<void> {
  const seeded = process.env.SEED_ADMIN_PASSWORD;
  if (!seeded) throw new Error('SEED_ADMIN_PASSWORD is not set.');

  const [username, password] = adminAccount();
  const admin = await settle(username, seeded, password);
  await send('PUT', '/admin/settings/identity-domain', admin, {
    domain: DOMAIN,
    confirmDomain: DOMAIN,
  });

  for (const [name, finalPassword, role] of PEOPLE) {
    const given = `${finalPassword}-first`;
    await send('POST', '/admin/users', admin, {
      username: name,
      email: `${name}@${DOMAIN}`,
      fullName: name,
      password: given,
      role,
    });
    await settle(name, given, finalPassword);
  }
  console.log(`Ready: ${username} and ${PEOPLE.map(([name]) => name).join(', ')}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
