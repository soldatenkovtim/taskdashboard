import { activity } from "../lib/review/activity";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { review, ballot, type Request360 } from "../lib/review/service";
import { standard } from "../lib/review/questions";
import { summarize } from "../lib/review/results";
import {
  sections,
  today,
  type Spec,
  type Overview,
  type Person,
  type FormData360,
  type Vote,
} from "../lib/review/model";
import type { Profile } from "../lib/types";
const admin: Profile = {
  id: "a",
  name: "Админ",
  role: "admin",
  access_status: "active",
};
const member: Profile = {
  ...admin,
  id: "b",
  name: "Коллега",
  role: "employee",
};
const manager: Person = {
  id: "a",
  name: "Админ",
  manager: true,
  job: "Директор",
  boss: "",
  team: "A",
};
const spec: Spec = {
  people: [manager, { ...manager, id: "b", manager: false, boss: "a" }],
  targets: ["a"],
  matrix: { a: ["a", "b"] },
  title: "Оценка",
  description: "",
  start: today(),
  end: today(7),
  min: 3,
  blocks: standard,
};
test("Варианты 360° и серверная проверка", () => {
  for (const [role, total] of [
    ["self", 36],
    ["peer", 26],
    ["report", 36],
    ["boss", 26],
  ] as const) {
    const questions = sections(standard, true, role).flatMap(
      (b) => b.questions,
    );
    assert.equal(questions.length, total);
    assert.equal(questions[0].label.startsWith("Я "), role === "self");
  }
  assert.throws(() =>
    ballot(spec, manager, { kind: "self", step: 0, answers: {} }, null, true),
  );
  assert.throws(() =>
    ballot(spec, manager, { kind: "peer", step: 0, answers: {} }, null, true),
  );
  assert.throws(() =>
    ballot(
      spec,
      manager,
      { kind: "peer", step: 0, answers: { "0-0": 6 } },
      null,
      false,
    ),
  );
});
test("Среднее по людям, порог каждой компетенции, защита малых групп", () => {
  const votes: Vote[] = [
    { kind: "peer", scores: { "0-0": 1, "0-1": 0 } },
    { kind: "boss", scores: { "0-0": 5, "0-1": 5 } },
    { kind: "peer", scores: { "0-0": 3, "1-0": 2 } },
    { kind: "self", scores: { "0-0": 5 } },
  ];
  const { rows } = summarize(spec, manager, votes, [], false);
  assert.equal(rows[0].all, 3);
  assert.equal(rows[0].self, 5);
  assert.equal(rows[0].peer, null);
  assert.equal(rows[0].boss, null);
  assert.equal(rows[1].all, null);
  assert.deepEqual(rows[1].hist, []);
  assert.equal(
    summarize({ ...spec, min: 4 }, manager, votes, [], false).rows[0].all,
    null,
  );
});
test("Одна ссылка для 10 гостей, самооценка администратора, назначения, модерация и права", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "create schema auth;create function auth.uid() returns text language sql as $$ select 'a'::text $$;create role anon;create role authenticated;create role service_role;create table profiles(id text,access_status text);insert into profiles values('a','active'),('b','active');create table notifications(recipient_id text,type text);",
  );
  await db.exec(readFileSync("supabase/migrations/012_review360.sql", "utf8"));
  await db.exec(
    readFileSync("supabase/migrations/013_review_settings.sql", "utf8"),
  );
  await db.exec(
    readFileSync("supabase/migrations/014_review_threshold.sql", "utf8"),
  );
  async function store(op: string, p: unknown) {
    if (op === "threshold")
      return (
        await db.query<{ r: string }>("select review_threshold($1::jsonb) r", [
          JSON.stringify(p),
        ])
      ).rows[0].r;
    if (op === "settings")
      return (
        await db.query<{ r: string }>("select review_settings($1::jsonb) r", [
          JSON.stringify(p),
        ])
      ).rows[0].r;
    return (
      await db.query<{ r: unknown }>("select review_store($1,$2::jsonb) r", [
        op,
        JSON.stringify(p),
      ])
    ).rows[0].r;
  }
  await db.exec("set role anon");
  await assert.rejects(() => store("list", {}));
  await db.exec("set role authenticated");
  await assert.rejects(() => store("threshold", {}), /permission denied/);
  await assert.rejects(() => store("settings", {}), /permission denied/);
  await assert.rejects(() => db.query("select * from review_votes"));
  await assert.rejects(() => store("list", {}));
  await db.exec("set role service_role");
  const call = (req: Request360, u?: Profile, g = "guest:0") =>
    review(req, store, u, g, [admin, member]);
  const list = async (u: Profile) =>
    ((await call({ action: "list" }, u)) as Overview[])[0];
  await assert.rejects(() => call({ action: "create", spec }, member));
  const id = (await call({ action: "draft", spec }, admin)) as string;
  assert.equal(await list(member), undefined);
  await call(
    { action: "draft", spec: { ...spec, min: 10, title: "Обновлено" }, id },
    admin,
  );
  assert.equal((await list(admin)).title, "Обновлено");
  await call({ action: "launch", id }, admin);
  await assert.rejects(() => call({ action: "draft", spec, id }, admin));
  const token = (await list(admin)).cycle!.links.a.token;
  assert.equal((await list(member)).cycle, undefined);
  assert.equal((await list(member)).assignments[0].kind, "report");
  const draft = { kind: "peer" as const, step: 0, answers: { "0-0": 4 } };
  await call({ action: "save", token, draft });
  assert.deepEqual(
    ((await call({ action: "open", token })) as FormData360).draft,
    draft,
  );
  assert.equal(
    (
      (await call(
        { action: "open", token },
        undefined,
        "guest:1",
      )) as FormData360
    ).draft,
    null,
  );
  const answers = Object.fromEntries(
    sections(standard, true, "self")
      .flatMap((b) => b.questions)
      .map((q) => [q.id, q.required ? 4 : "Комментарий"]),
  );
  await call(
    { action: "save", token, draft: { ...draft, kind: "self" } },
    admin,
  );
  await db.exec(
    "set role authenticated;select review_due();select review_due();reset role",
  );
  assert.equal(
    (
      await db.query(
        "select * from notifications where type='review_unfinished'",
      )
    ).rows.length,
    1,
  );
  await db.exec("set role service_role");
  const submission = { action: "send", token, draft: { ...draft, answers } };
  await Promise.all([
    ...Array.from({ length: 10 }, (_, i) =>
      call(submission, undefined, "guest:" + i),
    ),
    call(submission).catch(() => {}),
  ]);
  await call(
    { ...submission, draft: { ...submission.draft, kind: "self" } },
    admin,
  );
  await call(submission);
  const original = {
    min: 10,
    title: "Обновлено",
    description: spec.description,
    end: spec.end,
  };
  const settings = {
    min: 3,
    title: "Продлённый цикл",
    description: "Изменено",
    end: today(12),
  };
  const update = { action: "settings", id, original, settings };
  await assert.rejects(() => call(update, member));
  await assert.rejects(() =>
    call({ ...update, settings: { ...settings, end: today(-1) } }, admin),
  );
  for (const min of [2, 3.5]) {
    await assert.rejects(() =>
      call({ ...update, settings: { ...settings, min } }, admin),
    );
    await assert.rejects(
      () => store("threshold", { id, ...settings, original, min }),
      /invalid threshold/,
    );
  }
  await call(update, admin);
  await assert.rejects(() => call(update, admin), /Порог изменился/);
  const current = await list(admin);
  assert.equal(current.cycle?.spec.min, 3);
  assert.equal(current.title, settings.title);
  assert.equal(current.end, settings.end);
  assert.equal(current.cycle!.links.a.token, token);
  assert.equal(current.cycle!.links.a.dates.length, 10);
  assert.equal(current.reports.length, 0);
  assert.equal(current.assignments[0].state, "Завершён");
  await assert.rejects(() => call({ action: "close", id }, member));
  await call({ action: "close", id }, admin);
  await assert.rejects(() => call(submission, undefined, "guest:new"));
  await assert.rejects(() => call({ ...update, original: settings }, admin));
  const result = (await list(admin)).reports[0];
  assert.equal(result.count, 10);
  assert.equal(result.rows[0].self, 4);
  assert.equal(result.rows[0].all, 4);
  assert.equal(result.notes.filter((n) => !n.self).length, 50);
  await call(
    {
      action: "moderate",
      note: result.notes.find((n) => !n.self)!.id,
      id,
      approved: true,
    },
    admin,
  );
  await call({ action: "publish", id }, admin);
  assert.equal(
    (await list(admin)).reports[0].notes.filter((n) => !n.self).length,
    1,
  );
  assert.equal((await list(member)).reports.length, 0);
});

test("Динамика сотрудника объединяет гостей и назначения по Москве без самооценки", () => {
  const link = {
    token: "t",
    dates: ["2026-12-20", "2026-12-21"],
    guests: 1,
    progress: { a: "2026-12-20T14:00:00Z", b: "2026-12-20T21:30:00Z", c: null },
  };
  assert.deepEqual(activity("a", link), {
    received: 3,
    started: 2,
    self: true,
    days: [
      ["2026-12-20", 1],
      ["2026-12-21", 2],
    ],
  });
  assert.deepEqual(activity("c", link), {
    received: 4,
    started: 1,
    self: false,
    days: [
      ["2026-12-20", 2],
      ["2026-12-21", 2],
    ],
  });
});
