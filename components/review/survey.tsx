"use client";
import { useEffect, useRef, useState } from "react";
import {
  groups,
  sections,
  isText,
  type Draft,
  type Kind,
  type FormData360,
} from "@/lib/review/model";
import Avatar from "../avatar";
import { request, type Preview } from "./api";

const labels = [
  "Не могу оценить",
  "Совершенно не согласен",
  "Скорее не согласен",
  "Частично согласен",
  "Скорее согласен",
  "Полностью согласен",
];
export default function Survey({
  token,
  preview,
  back,
}: {
  token: string;
  preview: Preview;
  back?: () => void;
}) {
  const [form, setForm] = useState<FormData360>(),
    [draft, setDraft] = useState<Draft>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState("");
  const previous = useRef<Draft | undefined>(undefined);
  const queue = useRef(Promise.resolve()),
    revision = useRef(0),
    heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let mounted = true;
    request<FormData360>(preview, { token, action: "open" })
      .then((f) => {
        if (!mounted) return;
        setForm(f);
        if (f.draft) {
          previous.current = f.draft;
          setDraft(f.draft);
        }
      })
      .catch((e) => setError(e.message));
    return () => {
      mounted = false;
    };
  }, [token, preview]);
  function change(next: Draft) {
    previous.current = next;
    setDraft(next);
    setError("");
    setSaved("Сохраняем…");
    const rev = ++revision.current;
    queue.current = queue.current.then(async () => {
      if (rev !== revision.current) return;
      try {
        const res = await request<{ done: boolean }>(preview, {
          token,
          action: "save",
          draft: next,
        });
        if (res.done) setForm((f) => f && { ...f, done: true });
        if (rev === revision.current) setSaved("Черновик сохранён");
      } catch {
        if (rev === revision.current)
          setSaved("Не удалось сохранить черновик. Проверьте соединение.");
      }
    });
  }
  async function send() {
    setBusy(true);
    try {
      await queue.current;
      await request(preview, { token, action: "send", draft });
      setForm((f) => f && { ...f, done: true });
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const person = form?.person,
    blocks =
      draft && form && !form.done
        ? sections(form.blocks, form.person.manager, draft.kind)
        : [],
    step = draft?.step ?? 0,
    current = blocks[step];
  const missing = current?.questions.filter(
    (q) => q.required && !String(draft?.answers[q.id] ?? "").trim(),
  ).length;
  function go(step: number) {
    change({ ...draft!, step });
    requestAnimationFrame(() => {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: "start" });
    });
  }
  return (
    <div className="survey360">
      <div className="line360">
        {back ? (
          <button
            onClick={async () => {
              await queue.current;
              back();
            }}
            disabled={busy}
          >
            ← К списку
          </button>
        ) : (
          <strong>
            контур<span>✳</span>　/　Оценка 360°
          </strong>
        )}
        <small role="status">{form?.done ? "" : saved}</small>
      </div>
      {!form && !error && <p>Загружаем анкету…</p>}
      {form?.done ? (
        <article className="thanks360" role="status">
          <div>
            <h2>Спасибо за обратную связь!</h2>
            <p>Ответ принят. Повторное заполнение недоступно.</p>
          </div>
          <picture>
            <source
              media="(prefers-reduced-motion: reduce)"
              srcSet="/reactions/v2/youre-the-boss-poster.webp"
            />
            <img
              src="/reactions/v2/youre-the-boss.gif"
              width={256}
              height={256}
              alt="Героиня Контура отправляет воздушный поцелуй"
            />
          </picture>
        </article>
      ) : (
        form &&
        person && (
          <>
            <div className="line360">
              <Avatar name={person.name} avatar={person.avatar} />
              <div>
                <h2>{person.name}</h2>
                <p>{person.job}</p>
              </div>
              <small>
                {form.title} · до {form.end} (МСК)
              </small>
            </div>
            {!draft ? (
              <article>
                <h2>Оценка 360°</h2>
                <p>{form.description}</p>
                <p>
                  Оценки показываем в обобщённом виде. Самооценка отображается
                  отдельно. Не указывайте в комментариях имена и сведения, по
                  которым вас можно узнать.
                </p>
                <p>
                  Черновик сохраняется автоматически. Вернитесь по этой ссылке в
                  том же браузере, чтобы продолжить.
                </p>
                {form.kind ? (
                  <button
                    className="primary"
                    onClick={() =>
                      change({
                        step: 0,
                        answers: previous.current?.answers ?? {},
                        kind: form.kind!,
                      })
                    }
                  >
                    {form.kind === "self"
                      ? "Начать самооценку"
                      : "Начать опрос"}
                  </button>
                ) : (
                  <>
                    <h3>Ваша роль</h3>
                    <div className="line360">
                      {(
                        [
                          "peer",
                          "boss",
                          ...(person.manager ? ["report"] : []),
                        ] as Kind[]
                      ).map((k) => (
                        <button
                          key={k}
                          className="outline"
                          onClick={() =>
                            change({
                              kind: k,
                              step: 0,
                              answers: previous.current?.answers ?? {},
                            })
                          }
                        >
                          {k === "peer"
                            ? "Мы коллеги"
                            : k === "boss"
                              ? "Я руковожу сотрудником"
                              : "Это мой руководитель"}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </article>
            ) : (
              <>
                <progress max={blocks.length} value={step} />
                <small>
                  {current
                    ? "Раздел " + (step + 1) + " из " + blocks.length
                    : "Все разделы пройдены"}{" "}
                  · {groups[draft.kind]}
                </small>
                <h2 tabIndex={-1} ref={heading}>
                  {current?.title ?? "Подтвердите отправку"}
                </h2>
                {current ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!missing) go(step + 1);
                    }}
                  >
                    {isText(current) ? (
                      <p>
                        Старайтесь приводить конкретные примеры рабочих
                        ситуаций. Оценивайте действия и профессиональное
                        поведение коллеги, а не его личность.
                      </p>
                    ) : (
                      <p>
                        {labels
                          .slice(1)
                          .map((l, i) => i + 1 + " — " + l)
                          .join(" · ")}
                      </p>
                    )}
                    {current.questions.map((q) => {
                      const answer = draft.answers[q.id];
                      const update = (v: string | number) =>
                        change({
                          ...draft,
                          answers: { ...draft.answers, [q.id]: v },
                        });
                      return (
                        <fieldset key={q.id}>
                          <legend>
                            {q.label}
                            {!q.required && <small> · необязательно</small>}
                          </legend>
                          {isText(current) ? (
                            <textarea
                              aria-label={q.label}
                              maxLength={3000}
                              rows={4}
                              value={answer ?? ""}
                              onChange={(e) => update(e.target.value)}
                            />
                          ) : (
                            <div className="scale360">
                              {[1, 2, 3, 4, 5, 0].map((n) => (
                                <label key={n} title={labels[n]}>
                                  <input
                                    type="radio"
                                    name={q.id}
                                    aria-label={labels[n]}
                                    checked={answer === n}
                                    onChange={() => update(n)}
                                  />
                                  <span>{n || labels[n]}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </fieldset>
                      );
                    })}
                    <div className="line360">
                      <button
                        type="button"
                        className="outline"
                        onClick={() =>
                          step ? go(step - 1) : setDraft(undefined)
                        }
                      >
                        Назад
                      </button>
                      <small>
                        {missing ? "Осталось ответить: " + missing : ""}
                      </small>
                      <button className="primary" disabled={!!missing}>
                        {step === blocks.length - 1 ? "Проверить" : "Далее"} →
                      </button>
                    </div>
                  </form>
                ) : (
                  <article>
                    <p>После отправки изменить ответы будет нельзя.</p>
                    {blocks.map((b, i) => (
                      <details key={i}>
                        <summary>{b.title}</summary>
                        {b.questions.map((q) => (
                          <p key={q.id}>
                            {q.label}{" "}
                            <strong>
                              {typeof draft.answers[q.id] === "number"
                                ? labels[Number(draft.answers[q.id])]
                                : draft.answers[q.id] || "—"}
                            </strong>
                          </p>
                        ))}
                        <button disabled={busy} onClick={() => go(i)}>
                          Изменить
                        </button>
                      </details>
                    ))}
                    <div className="line360">
                      <button disabled={busy} onClick={() => go(step - 1)}>
                        Назад
                      </button>
                      <button
                        disabled={busy}
                        className="primary"
                        onClick={send}
                      >
                        Отправить ответы
                      </button>
                    </div>
                  </article>
                )}
              </>
            )}
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
