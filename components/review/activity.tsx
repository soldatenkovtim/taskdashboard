import { useState } from "react";
import { activity } from "@/lib/review/activity";
import { today, type Cycle } from "@/lib/review/model";
import type { Settings } from "@/lib/review/service";
import { Dropdown } from "../dropdown";

export function Activity({
  cycle,
  me,
  personId,
  choose,
  report,
}: {
  cycle: Cycle;
  me: string;
  personId: string;
  choose: (id: string) => void;
  report?: () => void;
}) {
  const { spec, links } = cycle;
  const people = spec.people.filter((p) => spec.targets.includes(p.id));
  const direct = people.filter((p) => p.boss === me);
  const { days, started, received, self } = activity(personId, links[personId]);
  const peak = Math.max(1, ...days.map(([, n]) => n));
  return (
    <article>
      <h3>Ответы по сотруднику</h3>
      <div className="line360">
        {spec.targets.includes(me) && (
          <button
            className={personId === me ? "primary" : "outline"}
            onClick={() => choose(me)}
          >
            Обо мне
          </button>
        )}
        <Dropdown
          label="Кого оценивают"
          value={personId}
          onChange={choose}
          options={people.map((p) => ({
            value: p.id,
            label: p.name + (p.boss === me ? " · подчинённый" : ""),
          }))}
        />
        {report && (
          <button className="outline" onClick={report}>
            Открыть отчёт
          </button>
        )}
      </div>
      {!!direct.length && (
        <div className="line360">
          <strong>Мои подчинённые</strong>
          {direct.map((p) => (
            <button
              key={p.id}
              className={p.id === personId ? "primary" : "outline"}
              onClick={() => choose(p.id)}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
      <div className="stats360">
        <div>
          Ответов окружающих<strong>{received}</strong>
        </div>
        <div>
          В процессе<strong>{started}</strong>
        </div>
        <div>
          Самооценка
          <strong>
            {self
              ? "Получена"
              : spec.matrix[personId].includes(personId)
                ? "Не получена"
                : "Не назначена"}
          </strong>
        </div>
      </div>
      <h3>Динамика ответов по дням · МСК</h3>
      {days.length ? (
        <div className="days360">
          {days.map(([day, n]) => (
            <div key={day}>
              <time dateTime={day}>{day.split("-").reverse().join(".")}</time>
              <progress value={n} max={peak} />
              <strong>{n}</strong>
            </div>
          ))}
        </div>
      ) : (
        <p>Пока никто не отправил оценку этого сотрудника.</p>
      )}
      <strong>
        Внешних ответов получено · {received}　Минимум · {spec.min}
        {received < spec.min && <>　Не хватает · {spec.min - received}</>}
      </strong>
      <p>
        {!report && "Администратор увидит результаты после завершения цикла. "}
        Для расчёта среднего балла по каждой компетенции нужны оценки от{" "}
        {spec.min} разных людей. Самооценка и «Не могу оценить» не учитываются.
      </p>
    </article>
  );
}

export function EditSettings({
  cycle,
  busy,
  save,
}: {
  cycle: Cycle;
  busy: boolean;
  save: (settings: Settings, original: Settings) => Promise<boolean>;
}) {
  const [original, edit] = useState<Settings>();
  const { title, description, end, start, min } = cycle.spec;
  if (!original)
    return (
      <button
        className="outline"
        onClick={() => edit({ title, description, end, min })}
      >
        Редактировать цикл
      </button>
    );
  return (
    <form
      className="edit360"
      onSubmit={async (e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        if (
          await save(
            {
              title: String(values.get("title")),
              description: String(values.get("description")),
              end: String(values.get("end")),
              min: Number(values.get("min")),
            },
            original,
          )
        )
          edit(undefined);
      }}
    >
      <h3>Настройки запущенного цикла</h3>
      <p>
        Ссылки, черновики и ответы сохранятся. Чтобы изменить вопросы,
        участников или назначения, скопируйте цикл.
      </p>
      <div className="grid360">
        <label>
          Название цикла
          <input
            name="title"
            defaultValue={original.title}
            required
            maxLength={120}
          />
        </label>
        <label>
          Дата окончания · МСК
          <input
            name="end"
            type="date"
            min={start > today() ? start : today()}
            defaultValue={original.end}
            required
          />
        </label>
        <label>
          Мин. внешних ответов
          <input
            name="min"
            type="number"
            defaultValue={original.min}
            min={3}
            step={1}
            required
          />
        </label>
      </div>
      <p>
        Минимум — 3. Порог действует для всех сотрудников этого цикла, включая
        уже полученные ответы.
      </p>
      <label>
        Цель опроса
        <textarea
          name="description"
          rows={2}
          defaultValue={original.description}
          maxLength={2000}
        />
      </label>
      <div className="line360">
        <button className="primary" disabled={busy}>
          Сохранить изменения
        </button>
        <button
          type="button"
          className="outline"
          disabled={busy}
          onClick={() => edit(undefined)}
        >
          Отмена
        </button>
      </div>
    </form>
  );
}
