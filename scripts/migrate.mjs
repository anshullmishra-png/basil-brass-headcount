// Applies supabase/migrations/*.sql in order to DATABASE_URL. Idempotent via schema_migrations.
import { Pool } from "@neondatabase/serverless";
import { readdirSync, readFileSync } from "node:fs";

const dir = "supabase/migrations";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const applied = new Set((await pool.query("select name from schema_migrations")).rows.map((r) => r.name));
  const hasEvents = (await pool.query("select to_regclass('public.events') as t")).rows[0].t !== null;
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (applied.has(f)) continue;
    if (f === "0001_init.sql" && hasEvents) {
      await pool.query("insert into schema_migrations(name) values ($1)", [f]);
      console.log(`marked ${f} as applied`);
      continue;
    }
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query(readFileSync(`${dir}/${f}`, "utf8"));
      await c.query("insert into schema_migrations(name) values ($1)", [f]);
      await c.query("COMMIT");
      console.log(`applied ${f}`);
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }
  console.log("migrations up to date");
} finally {
  await pool.end();
}
