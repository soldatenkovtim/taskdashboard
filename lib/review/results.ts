import {
  mean,
  isText,
  type Vote,
  type Note,
  type Spec,
  type Person,
  type Summary,
  type Report,
} from "./model";

// Suppress ALL subgroup lines when subtraction could reveal a small group.
export function summarize(
  spec: Spec,
  person: Person,
  votes: Vote[],
  notes: Note[],
  moderate: boolean,
): Report {
  const minimum = Math.max(3, spec.min);
  const rows: Summary[] = [];
  const visible: Note[] = [];
  const external = votes.filter(
    (v) => v.kind !== "self" && Object.values(v.scores).some((n) => n > 0),
  );
  spec.blocks.forEach((b, i) => {
    if (isText(b)) {
      b.questions.forEach((q, j) => {
        for (const n of notes.filter(
          (n) => n.question === "self:" + i + "-" + j,
        ))
          visible.push({
            ...n,
            question: "Самооценка · " + q.self,
            approved: true,
            self: true,
          });
        const entries = notes.filter((n) => n.question === i + "-" + j);
        if (entries.length >= minimum)
          for (const n of entries)
            if (moderate || n.approved)
              visible.push({ ...n, question: q.text });
      });
      return;
    }
    const scores = votes.flatMap((v) => {
      const values = b.questions
        .map((_, j) => v.scores[i + "-" + j])
        .filter((n) => n > 0);
      return values.length
        ? [{ kind: v.kind, score: mean(values)!, values }]
        : [];
    });
    const others = scores.filter((s) => s.kind !== "self");
    const enough = others.length >= minimum;
    const byKind = (k: string) => others.filter((s) => s.kind === k);
    const split = ["peer", "boss", "report"].every(
      (k) => !byKind(k).length || byKind(k).length >= minimum,
    );
    const avg = (k: string) =>
      split ? mean(byKind(k).map((s) => s.score)) : null;
    rows.push({
      title: b.title,
      type: b.type,
      all: enough ? mean(others.map((s) => s.score)) : null,
      self: scores.find((s) => s.kind === "self")?.score ?? null,
      peer: avg("peer"),
      boss: avg("boss"),
      report: avg("report"),
      count: enough ? others.length : null,
      hist: enough
        ? [1, 2, 3, 4, 5].map(
            (n) =>
              others.flatMap((s) => s.values).filter((v) => v === n).length,
          )
        : [],
    });
  });
  return {
    person,
    rows,
    notes: visible,
    count: external.length >= minimum ? external.length : null,
  };
}
