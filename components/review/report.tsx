import { useState } from "react";
import {
  groups,
  mean,
  fmt,
  type Summary,
  type Report,
} from "@/lib/review/model";
import { csv, xlsx } from "./export";
const lines = { all: "Окружающие", ...groups };
type Line = keyof typeof lines;
const colors = ["#df9da7", "#88bbe6", "#e7bb78", "#b7c6c6", "#b7a3ff"];
const keys = Object.keys(lines) as Line[];
const average = (values: (number | null | undefined)[]) =>
  mean(values.filter((v): v is number => v != null));
function Radar({ rows }: { rows: Summary[] }) {
  const [hidden, hide] = useState<Line[]>([]);
  const point = (i: number, n: number) => {
    const angle = (i * 2 * Math.PI) / rows.length;
    return [180 + Math.sin(angle) * n * 26, 180 - Math.cos(angle) * n * 26];
  };
  const polygon = (r: number) =>
    rows.map((_, i) => point(i, r).join(",")).join(" ");
  if (rows.length < 3) return null;
  return (
    <div className="radar360">
      <svg
        viewBox="0 0 360 360"
        role="img"
        aria-label="Оценки компетенций от 1 до 5. Номера соответствуют таблице"
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <polygon
            key={n}
            points={polygon(n)}
            fill="none"
            stroke="currentColor"
            opacity=".18"
          />
        ))}
        {rows.map((r, i) => (
          <g key={i}>
            <line
              x1="180"
              y1="180"
              x2={point(i, 5)[0]}
              y2={point(i, 5)[1]}
              stroke="currentColor"
              opacity=".15"
            />
            <text
              x={point(i, 5.7)[0]}
              y={point(i, 5.7)[1] + 5}
              textAnchor="middle"
              fill="currentColor"
            >
              {i + 1}
              <title>{r.title}</title>
            </text>
          </g>
        ))}
        {keys.map(
          (k, j) =>
            !hidden.includes(k) &&
            rows.map((r, i) => {
              const next = rows[(i + 1) % rows.length][k],
                v = r[k];
              if (v === null) return null;
              const [x, y] = point(i, v);
              return (
                <g key={k + i}>
                  {next !== null && (
                    <line
                      x1={x}
                      y1={y}
                      x2={point(i + 1, next)[0]}
                      y2={point(i + 1, next)[1]}
                      stroke={colors[j]}
                      strokeWidth="2"
                    />
                  )}
                  <circle cx={x} cy={y} r={3} fill={colors[j]}>
                    <title>
                      {r.title} · {lines[k]} {fmt(v)}
                    </title>
                  </circle>
                </g>
              );
            }),
        )}
      </svg>
      <div>
        {keys.map(
          (k, i) =>
            rows.some((r) => r[k] !== null) && (
              <label key={k} style={{ color: colors[i] }}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(k)}
                  onChange={() =>
                    hide(
                      hidden.includes(k)
                        ? hidden.filter((x) => x !== k)
                        : [...hidden, k],
                    )
                  }
                />{" "}
                {lines[k]} · {fmt(average(rows.map((r) => r[k])))}
              </label>
            ),
        )}
      </div>
    </div>
  );
}
function Findings({ rows }: { rows: Summary[] }) {
  const ranked = rows
    .filter((r) => r.all !== null)
    .sort((a, b) => b.all! - a.all!);
  const gaps = rows.filter(
    (r) => r.self !== null && r.all !== null && Math.abs(r.self - r.all) >= 1,
  );
  if (!ranked.length) return <p>Недостаточно данных</p>;
  const n = Math.min(3, Math.floor(ranked.length / 2));
  return (
    <>
      {n > 0 && ranked[0].all !== ranked.at(-1)?.all && (
        <>
          <p>
            <strong>Сильные стороны · </strong>
            {ranked
              .slice(0, n)
              .map((r) => r.title)
              .join(", ")}
          </p>
          <p>
            <strong>Возможные зоны развития · </strong>
            {ranked
              .slice(-n)
              .map((r) => r.title)
              .join(", ")}
          </p>
        </>
      )}
      {!!gaps.length && (
        <p>
          Расхождение от одного балла ·{" "}
          {gaps
            .map(
              (r) =>
                r.title +
                " (" +
                (r.self! > r.all! ? "+" : "") +
                fmt(r.self! - r.all!) +
                ")",
            )
            .join(", ")}
        </p>
      )}
    </>
  );
}
export function Personal({
  report,
  moderate,
}: {
  report: Report;
  moderate?: (note: string, approved: boolean) => void;
}) {
  const { person, rows, notes } = report;
  const main = rows.filter((r) => r.type === "scale");
  const table = [
    ["Компетенция", ...Object.values(lines), "Ранее", "Ответов"],
    ...rows.map((r) => [
      r.title,
      ...keys.map((k) => r[k]),
      r.previous,
      r.count,
    ]),
  ];
  return (
    <article className="personal360">
      <div className="line360">
        <h2>{person.name}</h2>
        <button
          className="outline"
          onClick={(e) => {
            const el = e.currentTarget.closest("article")!;
            el.classList.add("print360");
            window.print();
            el.classList.remove("print360");
          }}
        >
          Печать / PDF
        </button>
        <button onClick={() => csv(table)}>CSV</button>
        <button onClick={() => xlsx(table)}>XLSX</button>
      </div>
      <p>
        Окружающие · {fmt(average(main.map((r) => r.all)))} / 5　 Самооценка ·{" "}
        {fmt(average(main.map((r) => r.self)))} / 5　 Получено оценок ·{" "}
        {report.count ?? "Недостаточно данных"}
      </p>
      <Radar rows={main} />
      <Findings rows={main} />
      <div className="scroll360">
        <table>
          <thead>
            <tr>
              {table[0].map((l) => (
                <th key={l}>{l}</th>
              ))}
              <th>Я − другие</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  {r.type === "management" ? "Отдельно" : i + 1}. {r.title}
                </td>
                {keys.map((k) => (
                  <td key={k}>{fmt(r[k])}</td>
                ))}
                <td>{fmt(r.previous)}</td>
                <td>{r.count ?? "—"}</td>
                <td>
                  {fmt(
                    r.self !== null && r.all !== null ? r.self - r.all : null,
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Прочерк означает, что данных недостаточно или они скрыты для
        конфиденциальности.
      </p>
      {moderate && (
        <p className="moderate360">
          Отметьте безопасные комментарии для публикации. Исключите персональные
          данные и оскорбления.
        </p>
      )}
      {Array.from(new Set(notes.map((n) => n.question))).map((q) => (
        <section key={q}>
          <h3>{q}</h3>
          {notes
            .filter((n) => n.question === q)
            .map((n) => (
              <p key={n.id} className={!n.approved ? "moderate360" : ""}>
                {moderate && !n.self && (
                  <input
                    aria-label="Опубликовать комментарий"
                    type="checkbox"
                    checked={n.approved}
                    onChange={() => moderate(n.id, !n.approved)}
                  />
                )}{" "}
                {n.body}
              </p>
            ))}
        </section>
      ))}
    </article>
  );
}
export function Analytics({ reports }: { reports: Report[] }) {
  const [team, setTeam] = useState(""),
    [line, setLine] = useState<Line>("all");
  const selected = reports.filter((r) => !team || r.person.team === team);
  const rows = reports[0].rows.map((r, i) => {
    const cells = selected.map((t) => t.rows[i]);
    return {
      ...r,
      all: average(cells.map((c) => c[line])),
      self: average(cells.map((c) => c.self)),
      previous: line === "all" ? average(cells.map((c) => c.previous)) : null,
    };
  });
  const hist = [0, 1, 2, 3, 4].map((i) =>
    selected.flatMap((t) => t.rows).reduce((a, r) => a + (r.hist[i] ?? 0), 0),
  );
  const table = [
    ["Компетенция", lines[line], "Самооценка", "Ранее"],
    ...rows.map((r) => [r.title, r.all, r.self, r.previous]),
  ];
  return (
    <article>
      <div className="line360">
        <h2>Аналитика команды</h2>
        <select
          aria-label="Команда"
          value={team}
          onChange={(e) => setTeam(e.target.value)}
        >
          <option value="">Все команды</option>
          {Array.from(new Set(reports.map((r) => r.person.team)))
            .filter(Boolean)
            .map((t) => (
              <option key={t}>{t}</option>
            ))}
        </select>
        <select
          aria-label="Группа"
          value={line}
          onChange={(e) => setLine(e.target.value as Line)}
        >
          {keys
            .filter((k) => k !== "self")
            .map((k) => (
              <option key={k} value={k}>
                {lines[k]}
              </option>
            ))}
        </select>
        <button onClick={() => csv(table)}>CSV</button>
        <button onClick={() => xlsx(table)}>XLSX</button>
      </div>
      <Findings rows={rows.filter((r) => r.type === "scale")} />
      <div className="scroll360">
        <table>
          <thead>
            <tr>
              {table[0].map((l) => (
                <th key={l}>{l}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.title}</td>
                {[r.all, r.self, r.previous].map((v, j) => (
                  <td
                    key={j}
                    style={{
                      backgroundColor:
                        "rgba(159,153,227," + (v ?? 0) / 10 + ")",
                    }}
                  >
                    {fmt(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {line === "all" && (
        <p>
          Распределение внешних оценок　
          {hist.map((n, i) => i + 1 + " балл. — " + n).join("　·　")}
        </p>
      )}
    </article>
  );
}
