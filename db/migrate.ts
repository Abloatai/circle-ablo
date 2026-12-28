/**
 * Applies the migrations. `drizzle-kit migrate` does the same, but ends without a
 * word when one fails, and ours say which rows stopped them.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

migrate(drizzle(pool), { migrationsFolder: 'db/migrations' })
   .then(() => console.log('Migrations applied'))
   .catch((error: Error) => {
      console.error(error.cause instanceof Error ? error.cause.message : error);
      process.exitCode = 1;
   })
   .finally(() => pool.end());
