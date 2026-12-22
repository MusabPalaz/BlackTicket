/**
 * Creates the database role the API connects with, and sets what it may do.
 *
 * Migrations need a role that owns the tables; serving requests does not. An
 * owner can TRUNCATE the audit trail, or drop the rules that make it
 * append-only, so for as long as the API connected as one the trail was only as
 * safe as the API itself.
 *
 * Runs after every `migrate deploy`, connected as the owner. It is safe to
 * repeat: new tables get their grants, and a changed password takes effect.
 */
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';
import { Client } from 'pg';

loadEnv({ path: resolve(__dirname, '../../../.env') });

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

async function main(): Promise<void> {
  const role = process.env.APP_DB_USER || 'blackticket_app';
  const password = required('APP_DB_PASSWORD');
  const client = new Client({ connectionString: required('DATABASE_URL') });
  await client.connect();

  try {
    const { rows } = await client.query<{ owner: string; database: string }>(
      'SELECT current_user AS owner, current_database() AS database',
    );
    const { owner, database } = rows[0]!;
    if (role === owner) {
      throw new Error(`APP_DB_USER must not be "${owner}", the role that owns the tables.`);
    }

    const name = client.escapeIdentifier(role);
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);

    // One transaction, so a running API never meets a half-granted role.
    await client.query('BEGIN');
    await client.query(
      `${exists.rowCount ? 'ALTER' : 'CREATE'} ROLE ${name}
         LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
         PASSWORD ${client.escapeLiteral(password)}`,
    );
    for (const statement of [
      `GRANT CONNECT ON DATABASE ${client.escapeIdentifier(database)} TO ${name}`,
      `REVOKE CREATE ON SCHEMA public FROM PUBLIC`,
      `GRANT USAGE ON SCHEMA public TO ${name}`,
      `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${name}`,
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${name}`,
      `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${name}`,
      // The trail can be read and added to, never changed.
      `REVOKE UPDATE, DELETE ON "audit_log" FROM ${name}`,
      `REVOKE ALL ON "_prisma_migrations" FROM ${name}`,
    ]) {
      await client.query(statement);
    }
    await client.query('COMMIT');
    console.log(`Database role "${role}" is ready.`);
  } finally {
    // Ends the session, which rolls back anything not committed.
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
