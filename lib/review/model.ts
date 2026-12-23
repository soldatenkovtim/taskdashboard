export const groups = {
  peer: "Коллеги",
  boss: "Руководители",
  report: "Подчинённые",
  self: "Самооценка",
};
export type Kind = keyof typeof groups;
export type Person = {
  id: string;
  name: string;
  job: string;
  team: string;
  manager: boolean;
  boss: string;
  avatar?: string | null;
};
export type Question = {
  text: string;
  self: string;
  required: boolean;
  when: "all" | Kind | "others";
};
export type Block = {
  title: string;
  type: "scale" | "management" | "text" | "managementText";
  questions: Question[];
};
export type Spec = {
  title: string;
  description: string;
  start: string;
  end: string;
  min: number;
  people: Person[];
  targets: string[];
  matrix: Record<string, string[]>;
  blocks: Block[];
};
export type LinkInfo = {
  token: string;
  progress: Record<string, string | null>;
  guests: number;
  dates: string[];
};
export type Cycle = {
  id: string;
  spec: Spec;
  phase: "draft" | "live" | "closed" | "published" | "archive";
  links: Record<string, LinkInfo>;
};
export type Answers = Record<string, string | number>;
export type Draft = { kind: Kind; step: number; answers: Answers };
export type FormData360 = {
  title: string;
  description: string;
  end: string;
  person: Person;
  blocks: Block[];
  kind: Kind | null;
  draft?: Draft;
  done: boolean;
};
export function today(offset = 0) {
  return new Date(Date.now() + 10800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function status(c: Pick<Cycle, "phase" | "spec">) {
  if (c.phase === "live")
    return today() < c.spec.start
      ? "Запланирован"
      : today() > c.spec.end
        ? "Завершён"
        : "Активен";
  return {
    draft: "Черновик",
    closed: "Завершён",
    published: "Результаты опубликованы",
    archive: "Архив",
  }[c.phase];
}
export function relation(person: Person, actor: Person): Kind {
  return actor.id === person.id
    ? "self"
    : actor.boss === person.id
      ? "report"
      : person.boss === actor.id
        ? "boss"
        : "peer";
}
export function sections(blocks: Block[], manager: boolean, kind: Kind) {
  return blocks
    .map((b, i) => ({
      ...b,
      questions: b.questions
        .map((q, j) => ({
          ...q,
          id: i + "-" + j,
          label: kind === "self" ? q.self : q.text,
        }))
        .filter(
          (q) =>
            q.when === "all" ||
            q.when === kind ||
            (q.when === "others" && kind !== "self"),
        ),
    }))
    .filter(
      (b) =>
        b.questions.length &&
        (!b.type.startsWith("management") ||
          (manager && (kind === "report" || kind === "self"))),
    );
}
export const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
export const fmt = (v?: number | null) =>
  v == null ? "—" : v.toFixed(1).replace(".", ",");
export const isText = (b: Block) =>
  b.type === "text" || b.type === "managementText";
export type Vote = { kind: Kind; scores: Record<string, number> };
export type Note = {
  id: string;
  question: string;
  body: string;
  approved: boolean;
  self?: boolean;
};
export type Summary = {
  title: string;
  type: Block["type"];
  all: number | null;
  self: number | null;
  peer: number | null;
  boss: number | null;
  report: number | null;
  count: number | null;
  hist: number[];
  previous?: number | null;
};
export type Report = {
  person: Person;
  rows: Summary[];
  notes: Note[];
  count: number | null;
};
export type Assignment = {
  person: Person;
  token: string;
  kind: Kind;
  state: string;
};
export type Overview = {
  id: string;
  title: string;
  description: string;
  end: string;
  start: string;
  status: string;
  assignments: Assignment[];
  reports: Report[];
  cycle?: Cycle;
};
