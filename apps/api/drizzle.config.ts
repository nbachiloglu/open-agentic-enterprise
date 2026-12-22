import { defineConfig } from 'drizzle-kit';

/**
 * Drizzle Kit config: generate + apply migrations for the Postgres store.
 * DATABASE_URL must point at the local compose database (docker-compose.yml).
 */
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env['DATABASE_URL'] ?? 'postgres://<user>:<password>@localhost:5432/relay',
  },
});