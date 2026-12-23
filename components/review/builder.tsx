import { useState } from "react";
import {
  groups,
  today,
  type Block,
  type Spec,
  type Question,
  type Person,
} from "@/lib/review/model";
import { standard } from "@/lib/review/questions";
import type { Profile } from "@/lib/types";

const types = {
  scale: "Шкала",
  text: "Текст",
  management: "Шкала для руководителя",
  managementText: "Текст для руководителя",
};
const blank: Question = { text: "", self: "", required: true, when: "all" };
export function initial(
  profiles: Profile[],
  me: string,
  prior?: Spec,
  copy = false,
): Spec {
  const people = profiles
    .filter((p) => p.access_status === "active")
    .map(
      (p) =>
        prior?.people.find((a) => a.id === p.id) ?? {
          id: p.id,
          name: p.name,
          avatar: p.avatar_id,
          job: "",
          team: "",
          manager: false,
          boss: "",
        },
    );
  const exists = (id: string) => people.some((p) => p.id === id);
  const targets = copy && prior ? prior.targets.filter(exists) : [me];
  return {
    title: copy ? prior!.title + " · копия" : "Оценка 360°",
    description: copy
      ? prior!.description
      : "Помогите определить сильные стороны и направления развития.",
    start: today(),
    end: today(14),
    min: prior?.min ?? 3,
    people: people.map((p) => ({ ...p, boss: exists(p.boss) ? p.boss : "" })),
    targets,
    matrix: Object.fromEntries(
      targets.map((id) => [id, copy ? prior!.matrix[id].filter(exists) : [id]]),
    ),
    blocks: copy ? prior!.blocks : standard,
  };
}
type Props = {
  seed: Spec;
  editing: boolean;
  me: string;
  busy: boolean;
  submit: (spec: Spec, draft: boolean) => void;
  cancel: () => void;
};
export default function Builder({
  seed,
  me,
  busy,
  submit,
  cancel,
  editing,
}: Props) {
  const [s, set] = useState(seed);
  const { people, targets, matrix, blocks } = s;
  function edit(fn: (v: Spec) => void) {
    const next = structuredClone(s);
    fn(next);
    set(next);
  }
  function changePerson(id: string, patch: Partial<Person>) {
    edit((v) => {
      Object.assign(
        v.people.find((u) => u.id === id)!,
        patch,
      );
      if (patch.manager === false)
        for (const p of v.people) if (p.boss === id) p.boss = "";
    });
  }
  function select(id: string) {
    edit((v) => {
      if (v.targets.includes(id)) {
        v.targets = v.targets.filter((x) => x !== id);
        delete v.matrix[id];
      } else {
        v.targets.push(id);
        v.matrix[id] = [id];
      }
    });
  }
  function fill(predicate: (actor: Person, target: Person) => boolean) {
    edit((v) => {
      for (const t of people)
        if (targets.includes(t.id))
          v.matrix[t.id] = people
            .filter((a) => predicate(a, t))
            .map((a) => a.id);
    });
  }
  const count = Object.values(matrix).flat().length;
  return (
    <form
      className="build360"
      onSubmit={(e) => {
        e.preventDefault();
        submit(
          s,
          (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
            "draft",
        );
      }}
    >
      <div className="line360">
        <h2>{editing ? "Настройки черновика" : "Новый цикл"}</h2>
        <button type="button" className="outline" onClick={cancel}>
          Отмена
        </button>
      </div>
      <article>
        <h3>Кого оцениваем</h3>
        <p>
          Для каждого выбранного человека будет одна общая ссылка. Её можно
          отправить любому числу людей без регистрации.
        </p>
        <div className="line360">
          {people.map((p) => (
            <label key={p.id} className="pill360">
              <input
                type="checkbox"
                checked={targets.includes(p.id)}
                onChange={() => select(p.id)}
              />
              {p.name}
              {p.id === me ? " · это я" : ""}
            </label>
          ))}
        </div>
        <div className="grid360">
          {(["title", "start", "end", "min"] as const).map((k, i) => (
            <label key={k}>
              {
                [
                  "Название цикла",
                  "Начало · МСК",
                  "Окончание · МСК",
                  "Порог публикации",
                ][i]
              }
              <input
                required
                maxLength={120}
                type={i === 0 ? "text" : i === 3 ? "number" : "date"}
                min={i === 3 ? 3 : i === 2 ? s.start : undefined}
                value={s[k]}
                onChange={(e) =>
                  set({ ...s, [k]: i === 3 ? +e.target.value : e.target.value })
                }
              />
            </label>
          ))}
        </div>
        <label>
          Цель опроса
          <textarea
            rows={2}
            maxLength={2000}
            value={s.description}
            onChange={(e) => set({ ...s, description: e.target.value })}
          />
        </label>
      </article>
      <details>
        <summary>Сотрудники и руководители · {people.length}</summary>
        <p>
          Данные для этого цикла. Аккаунты, доступ и аватары управляются в
          разделе «Команда» и профиле.
        </p>
        {people.map((p) => (
          <div key={p.id} className="grid360">
            {(["name", "job", "team"] as const).map((k, i) => (
              <label key={k}>
                {["Имя", "Должность", "Команда"][i]}
                <input
                  maxLength={100}
                  required={!i}
                  value={p[k]}
                  onChange={(e) => changePerson(p.id, { [k]: e.target.value })}
                />
              </label>
            ))}
            <label>
              Руководитель
              <select
                value={p.boss}
                onChange={(e) => changePerson(p.id, { boss: e.target.value })}
              >
                <option value="">Не указан</option>
                {people
                  .filter((u) => u.manager && u.id !== p.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={p.manager}
                onChange={(e) =>
                  changePerson(p.id, { manager: e.target.checked })
                }
              />{" "}
              Управляет командой
            </label>
          </div>
        ))}
      </details>
      <details>
        <summary>Кто оценивает · {count} назначений</summary>
        <p>
          В строках — кто отвечает, в столбцах — кого оценивают. Пресеты
          заменяют текущие назначения. Гости отвечают независимо от матрицы.
        </p>
        <div className="line360">
          {Object.entries({
            "Только ссылка": () => false,
            Самооценка: (a: Person, t: Person) => a.id === t.id,
            "Все друг друга": (a: Person, t: Person) => a.id !== t.id,
            "Внутри команд": (a: Person, t: Person) =>
              a.id !== t.id && !!a.team && a.team === t.team,
            "Оценить руководителя": (a: Person, t: Person) => a.boss === t.id,
            "Оценить подчинённых": (a: Person, t: Person) => t.boss === a.id,
          }).map(([label, fn]) => (
            <button
              type="button"
              className="outline"
              key={label}
              onClick={() => fill(fn)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="scroll360">
          <table>
            <thead>
              <tr>
                <th>Отвечает</th>
                {targets.map((id) => (
                  <th key={id}>{people.find((p) => p.id === id)?.name}</th>
                ))}
                <th>Всего</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  {targets.map((id) => (
                    <td key={id}>
                      <input
                        type="checkbox"
                        aria-label={
                          p.name + " → " + people.find((t) => t.id === id)?.name
                        }
                        checked={matrix[id].includes(p.id)}
                        onChange={() =>
                          edit((v) => {
                            v.matrix[id] = matrix[id].includes(p.id)
                              ? matrix[id].filter((a) => a !== p.id)
                              : [...matrix[id], p.id];
                          })
                        }
                      />
                    </td>
                  ))}
                  <td>
                    {targets.filter((id) => matrix[id].includes(p.id)).length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>Конструктор анкеты · {blocks.length} блоков</summary>
        {blocks.map((b, i) => {
          const change = (fn: (block: Block) => void) =>
            edit((v) => fn(v.blocks[i]));
          return (
            <details key={i}>
              <summary>
                {i + 1}. {b.title} · {b.questions.length}
              </summary>
              <div className="line360">
                <input
                  aria-label="Компетенция"
                  value={b.title}
                  onChange={(e) => change((x) => (x.title = e.target.value))}
                />
                <select
                  aria-label="Тип блока"
                  value={b.type}
                  onChange={(e) =>
                    change((x) => (x.type = e.target.value as Block["type"]))
                  }
                >
                  {Object.entries(types).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => edit((v) => v.blocks.splice(i, 1))}
                >
                  Удалить блок
                </button>
              </div>
              {b.questions.map((q, j) => (
                <fieldset key={j}>
                  <label>
                    Вопрос {j + 1}
                    <textarea
                      value={q.text}
                      onChange={(e) =>
                        change((x) => (x.questions[j].text = e.target.value))
                      }
                    />
                  </label>
                  <label>
                    Для самооценки
                    <textarea
                      value={q.self}
                      onChange={(e) =>
                        change((x) => (x.questions[j].self = e.target.value))
                      }
                    />
                  </label>
                  <div className="line360">
                    <label>
                      <input
                        type="checkbox"
                        checked={q.required}
                        onChange={(e) =>
                          change(
                            (x) => (x.questions[j].required = e.target.checked),
                          )
                        }
                      />{" "}
                      Обязательный
                    </label>
                    <select
                      aria-label="Кому показывать"
                      value={q.when}
                      onChange={(e) =>
                        change(
                          (x) =>
                            (x.questions[j].when = e.target
                              .value as Question["when"]),
                        )
                      }
                    >
                      {Object.entries({
                        all: "Всем",
                        others: "Кроме себя",
                        ...groups,
                      }).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                    {[-1, 1].map((n) => (
                      <button
                        type="button"
                        key={n}
                        disabled={!b.questions[j + n]}
                        onClick={() =>
                          change((x) =>
                            x.questions.splice(
                              j + n,
                              0,
                              ...x.questions.splice(j, 1),
                            ),
                          )
                        }
                      >
                        {n < 0 ? "↑ Выше" : "↓ Ниже"}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => change((x) => x.questions.splice(j, 1))}
                    >
                      Удалить
                    </button>
                  </div>
                </fieldset>
              ))}
              <button
                type="button"
                className="outline"
                onClick={() => change((x) => x.questions.push({ ...blank }))}
              >
                + Вопрос
              </button>
            </details>
          );
        })}
        <button
          type="button"
          className="outline"
          onClick={() =>
            edit((v) =>
              v.blocks.push({
                title: "Новый блок",
                type: "scale",
                questions: [{ ...blank }],
              }),
            )
          }
        >
          + Блок
        </button>
      </details>
      <div className="line360">
        <button className="primary" disabled={!targets.length || busy}>
          Запустить опрос
        </button>
        <button
          className="outline"
          value="draft"
          disabled={!targets.length || busy}
        >
          Сохранить как черновик / шаблон
        </button>
        <small>
          Ссылок · {targets.length}　Назначений · {count}
        </small>
      </div>
    </form>
  );
}
