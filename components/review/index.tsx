"use client";
import { useEffect, useState } from "react";
import { Plus, Copy } from "lucide-react";
import type { Profile } from "@/lib/types";
import {
  today,
  type Cycle,
  type Overview,
  type Spec,
} from "@/lib/review/model";
import type { Request360 } from "@/lib/review/service";
import { request, type Preview } from "./api";
import Avatar from "../avatar";
import Builder, { initial } from "./builder";
import Survey from "./survey";
import { Personal, Analytics } from "./report";

function Monitor({ c, preview }: { c: Cycle; preview: Preview }) {
  const [filter, set] = useState(""),
    [team, setTeam] = useState(""),
    [state, setState] = useState(""),
    [copied, copy] = useState("");
  const { links, spec } = c;
  const tasks = spec.targets.flatMap((id) =>
    spec.matrix[id].map((actor) => ({
      actor,
      id,
      state: links[id].progress[actor]
        ? "Завершён"
        : links[id].progress[actor] === null
          ? "В процессе"
          : "Не начат",
    })),
  );
  const done = tasks.filter((t) => t.state === "Завершён").length,
    started = tasks.filter((t) => t.state === "В процессе").length;
  const dates = [
    ...Object.values(links).flatMap((l) => l.dates),
    ...Object.values(links)
      .flatMap((l) => Object.values(l.progress))
      .filter(Boolean)
      .map((d) =>
        new Date(Date.parse(d!) + 10800000).toISOString().slice(0, 10),
      ),
  ];
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  return (
    <article>
      <h3>Ссылки и прохождение</h3>
      <p>
        Участников ·{" "}
        {new Set([...spec.targets, ...tasks.map((t) => t.actor)]).size}　
        Назначено · {tasks.length}　 Завершено · {done}　 В процессе · {started}
        　 Не начато · {tasks.length - started - done}
      </p>
      {!!tasks.length && (
        <>
          <progress max={100} value={pct} />
          <small>{pct}% назначенных анкет</small>
        </>
      )}
      <p>
        По общей ссылке · {dates.length - done} ответов,{" "}
        {Object.values(links).reduce((n, l) => n + l.guests, 0)} в процессе.
        Гости не входят в процент назначений.
      </p>
      {spec.targets.map((id) => {
        const p = spec.people.find((a) => a.id === id)!,
          l = links[id];
        const url =
          location.origin + "/360/" + l.token + (preview ? "?demo=1" : "");
        return (
          <div key={id} className="line360">
            <Avatar name={p.name} avatar={p.avatar} />
            <strong>{p.name}</strong>
            <small>
              Ответов ·{" "}
              {l.dates.length +
                Object.values(l.progress).filter(Boolean).length}
            </small>
            {c.phase === "live" && spec.end >= today() && (
              <>
                <input
                  aria-label={"Ссылка для оценки " + p.name}
                  value={url}
                  readOnly
                  onFocus={(e) => e.target.select()}
                />
                <button
                  className="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(url);
                      copy(id);
                    } catch {
                      copy("manual");
                    }
                  }}
                >
                  <Copy size={15} />
                  {copied === id ? "Скопировано" : "Скопировать ссылку"}
                </button>
              </>
            )}
          </div>
        );
      })}
      {copied === "manual" && <p>Выделите ссылку и скопируйте вручную.</p>}
      <details>
        <summary>Динамика и назначения</summary>
        <p>
          {Array.from(new Set(dates))
            .sort()
            .map((d) => d + " · " + dates.filter((x) => x === d).length)
            .join("　") || "Пока нет ответов"}
        </p>
        <div className="line360">
          <input
            placeholder="Кто отвечает"
            value={filter}
            onChange={(e) => set(e.target.value)}
          />
          <select
            aria-label="Подразделение"
            value={team}
            onChange={(e) => setTeam(e.target.value)}
          >
            <option value="">Все команды</option>
            {Array.from(new Set(spec.people.map((p) => p.team)))
              .filter(Boolean)
              .map((t) => (
                <option key={t}>{t}</option>
              ))}
          </select>
          <select
            aria-label="Статус"
            value={state}
            onChange={(e) => setState(e.target.value)}
          >
            <option value="">Все статусы</option>
            {["Завершён", "В процессе", "Не начат"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {spec.people
          .filter(
            (p) =>
              p.name.toLowerCase().includes(filter.toLowerCase()) &&
              (!team || team === p.team),
          )
          .map((p) => {
            const list = tasks.filter(
              (t) => t.actor === p.id && (!state || t.state === state),
            );
            return (
              !!list.length && (
                <p key={p.id}>
                  <strong>
                    {p.name} ·{" "}
                    {list.filter((t) => t.state === "Завершён").length}/
                    {list.length}
                  </strong>
                  　
                  {list
                    .map(
                      (t) =>
                        spec.people.find((x) => x.id === t.id)?.name +
                        " — " +
                        t.state,
                    )
                    .join("　")}
                </p>
              )
            );
          })}
      </details>
    </article>
  );
}
export default function Reviews({
  preview,
  me,
  profiles,
}: {
  preview: Preview;
  me: Profile;
  profiles: Profile[];
}) {
  const admin = me.role === "admin";
  const [items, set] = useState<Overview[]>(),
    [selected, select] = useState(""),
    [seed, build] = useState<Spec>(),
    [token, open] = useState(""),
    [editing, edit] = useState<string>(),
    [busy, lock] = useState(true),
    [error, fail] = useState(""),
    [message, say] = useState(""),
    [tab, show] = useState("");
  const item = items?.find((i) => i.id === selected) ?? items?.[0],
    cycle = item?.cycle;
  async function run(body?: Request360) {
    lock(true);
    fail("");
    say("");
    try {
      if (body) {
        const result = await request<string>(preview, body);
        if (body.spec) {
          select(result);
          build(undefined);
          edit(undefined);
          show("");
          window.scrollTo(0, 0);
        }
        if (body.action === "remind")
          say("Напоминания отправлены в раздел уведомлений.");
      }
      set(await request<Overview[]>(preview, { action: "list" }));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void run();
  }, [preview]);
  if (token)
    return (
      <div className="r360">
        <Survey
          token={token}
          preview={preview}
          back={() => {
            open("");
            void run();
          }}
        />
      </div>
    );
  const done =
    item?.assignments.filter((a) => a.state === "Завершён").length ?? 0;
  return (
    <div className="r360">
      {seed ? (
        <Builder
          seed={seed}
          editing={!!editing}
          me={me.id}
          busy={busy}
          submit={(spec, draft) =>
            run({ action: draft ? "draft" : "create", spec, id: editing })
          }
          cancel={() => {
            build(undefined);
            edit(undefined);
            fail("");
          }}
        />
      ) : (
        <>
          <div className="line360">
            {admin && (
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  build(initial(profiles, me.id, items?.[0]?.cycle?.spec))
                }
              >
                <Plus size={16} /> Новый опрос 360°
              </button>
            )}
            {items?.length ? (
              <select
                aria-label="Цикл"
                value={item?.id}
                onChange={(e) => {
                  select(e.target.value);
                  show("");
                  say("");
                }}
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title} · {i.start} · {i.status}
                  </option>
                ))}
              </select>
            ) : null}
            <button className="outline" disabled={busy} onClick={() => run()}>
              Обновить
            </button>
          </div>
          {preview && (
            <p>
              Деморежим · используйте тестовые данные. Опросы хранятся до
              перезапуска локального сервера.
            </p>
          )}
          {items && !item && (
            <article>
              <h2>
                {admin ? "Создайте первый опрос" : "Пока нет назначенных анкет"}
              </h2>
              <p>
                {admin
                  ? "Выберите себя или коллегу и отправьте одну ссылку всем участникам. Регистрация для ответа не нужна."
                  : "Здесь появятся задания и опубликованные отчёты."}
              </p>
            </article>
          )}
          {item && (
            <section key={item.id}>
              <div className="line360">
                <h2>{item.title}</h2>
                <span className="pill360">{item.status}</span>
                <small>
                  {item.start} — {item.end} · МСК
                </small>
              </div>
              <p>{item.description}</p>
              {cycle && (
                <>
                  <div className="line360">
                    <button
                      className="outline"
                      onClick={() =>
                        build(initial(profiles, me.id, cycle.spec, true))
                      }
                    >
                      Копировать цикл
                    </button>
                    {cycle.phase === "draft" && (
                      <button
                        className="outline"
                        onClick={() => {
                          edit(cycle.id);
                          const { title, start, end } = cycle.spec;
                          build({
                            ...initial(profiles, me.id, cycle.spec, true),
                            title,
                            start,
                            end,
                          });
                        }}
                      >
                        Редактировать черновик
                      </button>
                    )}
                    {(
                      [
                        ["launch", "Запустить опрос", cycle.phase === "draft"],
                        ["remind", "Напомнить", item.status === "Активен"],
                        [
                          "close",
                          "Завершить",
                          item.status === "Активен" ||
                            item.status === "Запланирован",
                        ],
                        [
                          "publish",
                          "Опубликовать отчёты",
                          item.status === "Завершён",
                        ],
                        ["archive", "В архив", cycle.phase === "published"],
                      ] as const
                    ).map(
                      ([action, label, visible]) =>
                        visible && (
                          <button
                            key={action}
                            disabled={busy}
                            className="outline"
                            onClick={() => {
                              if (
                                !["close", "publish"].includes(action) ||
                                confirm(
                                  label + "? Отменить это действие нельзя.",
                                )
                              )
                                void run({ id: item.id, action });
                            }}
                          >
                            {label}
                          </button>
                        ),
                    )}
                  </div>
                  {cycle.phase !== "draft" && (
                    <Monitor c={cycle} preview={preview} />
                  )}
                </>
              )}
              {!!item.assignments.length && (
                <article>
                  <h3>
                    Мои анкеты · {done} из {item.assignments.length}
                  </h3>
                  <progress value={done} max={item.assignments.length} />
                  {item.assignments.map((a) => (
                    <div key={a.token} className="line360">
                      <Avatar name={a.person.name} avatar={a.person.avatar} />
                      <strong>{a.person.name}</strong>
                      <span>
                        {a.person.job && a.person.job + " · "}
                        {
                          {
                            peer: "Коллега",
                            self: "Самооценка",
                            report: "Руководитель",
                            boss: "Подчинённый",
                          }[a.kind]
                        }
                      </span>
                      <small>{a.state}</small>
                      {a.state !== "Завершён" && item.status === "Активен" && (
                        <button
                          className="primary"
                          onClick={() => open(a.token)}
                        >
                          {a.state === "В процессе" ? "Продолжить" : "Пройти"}
                        </button>
                      )}
                    </div>
                  ))}
                </article>
              )}
              {!!item.reports.length && (
                <>
                  {admin && (
                    <div className="line360">
                      <button
                        className={tab === "team" ? "primary" : "outline"}
                        onClick={() => show("team")}
                      >
                        Аналитика команды
                      </button>
                      {item.reports.map((r) => (
                        <button
                          key={r.person.id}
                          className={
                            (tab || item.reports[0].person.id) === r.person.id
                              ? "primary"
                              : "outline"
                          }
                          onClick={() => show(r.person.id)}
                        >
                          {r.person.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {tab === "team" ? (
                    <Analytics reports={item.reports} />
                  ) : (
                    <Personal
                      report={
                        item.reports.find((r) => r.person.id === tab) ??
                        item.reports[0]
                      }
                      moderate={
                        admin && item.status === "Завершён"
                          ? (note, approved) =>
                              run({
                                action: "moderate",
                                note,
                                approved,
                                id: item.id,
                              })
                          : undefined
                      }
                    />
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
      {busy && <p role="status">Загрузка…</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
