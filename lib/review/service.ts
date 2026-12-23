import {
  groups,
  sections,
  isText,
  relation,
  status,
  today,
  type Person,
  type Spec,
  type Draft,
  type Kind,
  type Cycle,
  type Overview,
  type Report,
  type Vote,
  type Note,
} from "./model";
import { summarize } from "./results";
import type { Profile } from "../types";

export class ReviewError extends Error {}
function check(
  value: unknown,
  msg = "Проверьте параметры опроса",
): asserts value {
  if (!value) throw new ReviewError(msg);
}
type Store = (op: string, p: Record<string, unknown>) => Promise<unknown>;
const text = (v: string, max = 500) => typeof v === "string" && v.length <= max;
function validate(spec: Spec, profiles: Profile[]) {
  const date = (v: string) =>
    /^\d{4}-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().startsWith(v);
  check(
    spec &&
      text(spec.title, 120) &&
      spec.title.trim() &&
      text(spec.description, 2000) &&
      date(spec.start) &&
      date(spec.end) &&
      spec.start <= spec.end &&
      Number.isInteger(spec.min) &&
      spec.min >= 3,
  );
  check(
    Array.isArray(spec.people) &&
      Array.isArray(spec.targets) &&
      spec.targets.length &&
      new Set(spec.targets).size === spec.targets.length,
    "Выберите сотрудника для оценки",
  );
  const ids = new Set(spec.people.map((p) => p.id));
  check(
    ids.size === spec.people.length && spec.targets.every((id) => ids.has(id)),
  );
  for (const p of spec.people) {
    const profile = profiles.find((u) => u.id === p.id);
    check(
      profile &&
        text(p.name, 100) &&
        p.name.trim() &&
        text(p.team) &&
        text(p.job) &&
        typeof p.manager === "boolean" &&
        (!p.boss ||
          (p.boss !== p.id &&
            spec.people.some((a) => a.id === p.boss && a.manager))),
      "Проверьте сотрудников и руководителей",
    );
    p.avatar = profile.avatar_id;
  }
  check(
    Object.keys(spec.matrix).length === spec.targets.length &&
      spec.targets.every(
        (id) =>
          Array.isArray(spec.matrix[id]) &&
          spec.matrix[id].every((a) => ids.has(a)) &&
          new Set(spec.matrix[id]).size === spec.matrix[id].length,
      ),
  );
  check(
    Array.isArray(spec.blocks) &&
      spec.blocks.length <= 40 &&
      spec.blocks.some(
        (b) => b.type === "scale" && b.questions.some((q) => q.when === "all"),
      ),
    "Добавьте общий вопрос со шкалой для всех",
  );
  for (const b of spec.blocks) {
    check(
      text(b.title, 100) &&
        b.title.trim() &&
        ["scale", "management", "text", "managementText"].includes(b.type) &&
        Array.isArray(b.questions) &&
        b.questions.length &&
        b.questions.length <= 50,
    );
    for (const q of b.questions)
      check(
        text(q.text) &&
          q.text.trim() &&
          text(q.self) &&
          q.self.trim() &&
          typeof q.required === "boolean" &&
          ["all", "others", ...Object.keys(groups)].includes(q.when),
        "Заполните обе формулировки вопросов",
      );
  }
}
export function ballot(
  spec: Spec,
  person: Person,
  d: Draft,
  forced: Kind | null,
  send: boolean,
) {
  check(
    d &&
      d.answers &&
      typeof d.answers === "object" &&
      (forced
        ? d.kind === forced
        : ["peer", "boss", ...(person.manager ? ["report"] : [])].includes(
            d.kind,
          )),
    "Укажите вашу роль",
  );
  const list = sections(spec.blocks, person.manager, d.kind);
  check(Number.isInteger(d.step) && d.step >= 0 && d.step <= list.length);
  const scores: Record<string, number> = {},
    notes: Record<string, string> = {};
  for (const b of list)
    for (const q of b.questions) {
      const v = d.answers[q.id];
      if (v === undefined || (typeof v === "string" && !v.trim())) {
        check(!send || !q.required, "Ответьте на обязательные вопросы");
      } else if (isText(b)) {
        check(typeof v === "string" && text(v, 3000));
        notes[q.id] = v;
      } else {
        check(typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 5);
        scores[q.id] = v;
      }
    }
  return send
    ? {
        scores,
        notes:
          d.kind === "self"
            ? Object.fromEntries(
                Object.entries(notes).map(([k, v]) => ["self:" + k, v]),
              )
            : notes,
        kind: d.kind,
      }
    : {
        draft: { step: d.step, kind: d.kind, answers: { ...scores, ...notes } },
      };
}
export type Settings = Pick<Spec, "title" | "description" | "end" | "min">;
export type Request360 = {
  settings?: Settings;
  original?: Settings;
  action: string;
  token?: string;
  id?: string;
  spec?: Spec;
  draft?: Draft;
  note?: string;
  approved?: boolean;
};
export async function review(
  req: Request360,
  store: Store,
  user: Profile | undefined,
  guest: string,
  profiles: Profile[],
) {
  const { action, token, id } = req;
  const me = user?.id,
    admin = user?.role === "admin";
  if (["open", "save", "send"].includes(action)) {
    check(
      typeof token === "string" &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
          token,
        ),
      "Ссылка недействительна",
    );
    let actor = me ?? guest;
    let form = (await store("get", { token, actor })) as Pick<
      Cycle,
      "spec" | "phase"
    > & { target: string; done: boolean; draft: Draft | null };
    check(form, "Ссылка недействительна");
    if (
      me &&
      !form.spec.matrix[form.target].includes(me) &&
      form.target !== me
    ) {
      actor = "guest:account:" + me;
      form = (await store("get", { token, actor })) as typeof form;
    }
    if (form.done) return { done: true };
    check(
      status(form) === "Активен",
      status(form) === "Запланирован"
        ? "Начало опроса " + form.spec.start
        : "Приём ответов завершён",
    );
    const { spec, target } = form,
      person = spec.people.find((p) => p.id === target)!;
    const assigned = me && spec.matrix[target].includes(me);
    check(me !== target || assigned, "Самооценка не назначена");
    const kind = assigned
      ? relation(
          person,
          spec.people.find((p) => p.id === me)!,
        )
      : null;
    if (action === "open")
      return {
        title: spec.title,
        description: spec.description,
        end: spec.end,
        blocks: spec.blocks,
        person: { ...person, boss: "", team: "", id: "" },
        kind,
        draft: form.draft,
        done: false,
      };
    check(req.draft);
    await store(action, {
      token,
      actor,
      ...ballot(spec, person, req.draft, kind, action === "send"),
    });
    return { done: action === "send" };
  }
  check(user && me, "Войдите в аккаунт");
  if (action === "create" || action === "draft") {
    check(admin && req.spec, "Нет доступа");
    const spec = req.spec;
    validate(spec, profiles);
    const live = action === "create";
    check(!live || spec.end >= today(), "Срок уже истёк");
    return store("create", {
      id,
      spec,
      phase: live ? "live" : "draft",
      notice: "review_launch",
      recipients: live ? Object.values(spec.matrix).flat() : [],
    });
  }
  const cycles = (await store("list", {})) as Cycle[];
  if (action === "list") {
    const output: Overview[] = [];
    for (const c of cycles) {
      const { spec, phase, links } = c;
      if (!admin && phase === "draft") continue;
      const state = status(c);
      const assignments = spec.targets.flatMap((target) => {
        if (!spec.matrix[target].includes(me) || phase === "draft") return [];
        const person = spec.people.find((p) => p.id === target)!;
        const link = links[target];
        return [
          {
            person: { ...person, boss: "" },
            token: link.token,
            kind: relation(
              person,
              spec.people.find((p) => p.id === me)!,
            ),
            state: link.progress[me]
              ? "Завершён"
              : !["Активен", "Запланирован"].includes(state)
                ? "Просрочен"
                : link.progress[me] === null
                  ? "В процессе"
                  : "Не начат",
          },
        ];
      });
      const reports: Report[] = [];
      if (
        phase === "published" ||
        phase === "archive" ||
        (admin && state === "Завершён")
      ) {
        for (const target of spec.targets) {
          if (!admin && target !== me) continue;
          const { votes, notes } = (await store("results", {
            token: links[target].token,
          })) as { votes: Vote[]; notes: Note[] };
          const person = spec.people.find((p) => p.id === target)!;
          reports.push(
            summarize(
              spec,
              person,
              votes,
              notes,
              !!admin && state === "Завершён",
            ),
          );
        }
      }
      if (admin || assignments.length || reports.length)
        output.push({
          id: c.id,
          title: spec.title,
          description: spec.description,
          start: spec.start,
          end: spec.end,
          status: state,
          assignments,
          reports,
          cycle: admin ? c : undefined,
        });
    }
    for (const [index, item] of output.entries())
      for (const report of item.reports) {
        const prior = output
          .slice(index + 1)
          .find(
            (o) =>
              o.reports.some((r) => r.person.id === report.person.id) &&
              ["Результаты опубликованы", "Архив"].includes(o.status),
          );
        if (!prior) continue;
        const blocks = (id: string) =>
          cycles
            .find((c) => c.id === id)!
            .spec.blocks.filter((b) => !isText(b));
        const old = blocks(prior.id);
        blocks(item.id).forEach((b, i) => {
          const j = old.findIndex(
            (x) => JSON.stringify(x) === JSON.stringify(b),
          );
          if (j >= 0)
            report.rows[i].previous = prior.reports.find(
              (r) => r.person.id === report.person.id,
            )!.rows[j].all;
        });
      }
    return output;
  }
  const c = cycles.find((x) => x.id === id);
  check(admin && c, "Нет доступа");
  const expected = c.phase,
    base = { id, expected };
  if (action === "settings") {
    const { settings, original } = req;
    check(
      c.phase === "live" && c.spec.end >= today(),
      "Сбор ответов уже завершён",
    );
    check(
      settings &&
        original &&
        text(settings.title, 120) &&
        settings.title.trim() &&
        text(settings.description, 2000),
      "Проверьте название и описание",
    );
    const { title, description, end, min } = settings;
    check(
      Number.isSafeInteger(min) && min >= 3,
      "Укажите целое число внешних ответов от 3",
    );
    check(original.min === c.spec.min, "Порог изменился. Обновите страницу.");
    check(
      typeof end === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(end) &&
        Number.isFinite(Date.parse(end)) &&
        new Date(end).toISOString().startsWith(end) &&
        end >= today() &&
        end >= c.spec.start,
      "Проверьте дату окончания",
    );
    return store(min === original.min ? "settings" : "threshold", {
      min,
      id,
      title: title.trim(),
      description,
      end,
      original,
    });
  }
  if (action === "launch") validate(c.spec, profiles);
  if (action === "moderate") {
    check(status(c) === "Завершён" && typeof req.approved === "boolean");
    return store("moderate", {
      ...base,
      note: req.note,
      approved: req.approved,
    });
  }
  const pending = Object.entries(c.spec.matrix).flatMap(([target, actors]) =>
    actors.filter((a) => !c.links[target].progress[a]),
  );
  if (action === "remind") {
    check(status(c) === "Активен");
    return store("notify", {
      ...base,
      recipients: pending,
      notice: "review_reminder",
    });
  }
  const phase =
    action === "launch" && expected === "draft" && c.spec.end >= today()
      ? "live"
      : action === "close" && expected === "live"
        ? "closed"
        : action === "publish" && status(c) === "Завершён"
          ? "published"
          : action === "archive" && expected === "published"
            ? "archive"
            : null;
  check(phase, "Проверьте статус цикла и сроки");
  return store("phase", {
    ...base,
    phase,
    notice: phase === "live" ? "review_launch" : "review_published",
    recipients:
      phase === "published" ? c.spec.targets : phase === "live" ? pending : [],
  });
}
