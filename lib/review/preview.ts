import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { devPreviewEnabled } from "../dev-preview";
const scope = globalThis as typeof globalThis & {
  reviewDemo?: Promise<PGlite>;
};
async function init() {
  const db = new PGlite();
  await db.exec(
    "create schema auth;create function auth.uid() returns text language sql as $$ select 'a'::text $$;create role anon;create role authenticated;create role service_role;create table profiles(id text,access_status text);create table notifications(recipient_id text,type text);",
  );
  await db.exec(
    await readFile(
      process.cwd() + "/supabase/migrations/012_review360.sql",
      "utf8",
    ),
  );
  return db;
}
export async function demoStore(op: string, p: unknown) {
  if (!devPreviewEnabled()) throw Error();
  const db = await (scope.reviewDemo ??= init());
  if (op === "settings" || op === "threshold") {
    await db.exec(
      await readFile(
        process.cwd() + "/supabase/migrations/013_review_settings.sql",
        "utf8",
      ),
    );
    if (op === "threshold")
      await db.exec(
        await readFile(
          process.cwd() + "/supabase/migrations/014_review_threshold.sql",
          "utf8",
        ),
      );
    return (
      await db.query<{ value: string }>(
        op === "threshold"
          ? "select review_threshold($1::jsonb) as value"
          : "select review_settings($1::jsonb) as value",
        [JSON.stringify(p)],
      )
    ).rows[0].value;
  }
  return (
    await db.query<{ value: unknown }>(
      "select review_store($1,$2::jsonb) as value",
      [op, JSON.stringify(p)],
    )
  ).rows[0].value;
}
