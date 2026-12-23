import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { configured, supabase } from "@/lib/supabase";
import { devPreviewEnabled } from "@/lib/dev-preview";
import { previewData } from "@/lib/preview-data";
import { review, ReviewError } from "@/lib/review/service";
import type { Profile } from "@/lib/types";

export async function POST(req: NextRequest) {
  const fail = (error: string, status = 400) =>
    NextResponse.json({ error }, { status });
  if (req.headers.get("origin") !== req.nextUrl.origin)
    return fail("Недопустимый источник", 403);
  try {
    const input = await req.json();
    const preview =
      devPreviewEnabled() &&
      ["admin", "employee", "guest"].includes(input.preview);
    let user: Profile | undefined,
      profiles: Profile[] = [];
    let store: (op: string, p: Record<string, unknown>) => Promise<unknown>;
    if (preview) {
      const demo = previewData(
        5,
        input.preview === "admin" ? "admin" : "employee",
      );
      profiles = demo.profiles;
      if (input.preview !== "guest") user = demo.profile;
      store = (await import("@/lib/review/preview")).demoStore;
    } else {
      const key = process.env.SUPABASE_SECRET_KEY;
      if (!configured() || !key)
        return fail(
          "Для оценки 360° подключите Supabase и серверный ключ.",
          503,
        );
      const db = await supabase();
      const {
        data: { user: auth },
        error,
      } = await db.auth.getUser();
      if (auth) {
        const { data } = await db
          .from("profiles")
          .select("*")
          .eq("id", auth.id)
          .single();
        if (data?.access_status !== "active") return fail("Нет доступа", 403);
        user = data;
        if (
          user?.role === "admin" &&
          ["create", "draft", "launch"].includes(input.action)
        ) {
          const list = await db
            .from("profiles")
            .select("*")
            .eq("access_status", "active");
          if (list.error) throw list.error;
          profiles = list.data;
        }
      } else if (error && error.name !== "AuthSessionMissingError")
        return fail("Обновите сессию", 401);
      const server = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      store = async (op, p) => {
        const { data, error } =
          op === "threshold"
            ? await server.rpc("review_threshold", { p })
            : op === "settings"
              ? await server.rpc("review_settings", { p })
              : await server.rpc("review_store", { op, p });
        if (op === "threshold" && error?.code === "PGRST202")
          throw new ReviewError(
            "Для изменения порога примените миграцию 014_review_threshold.sql в Supabase.",
          );
        if (op === "settings" && error?.code === "PGRST202")
          throw new ReviewError(
            "Для редактирования примените миграцию 013_review_settings.sql в Supabase.",
          );
        if (error) throw error;
        return data;
      };
    }
    const cookie = req.cookies.get("review360")?.value;
    const key = cookie || randomUUID();
    if (!user && !cookie && ["send", "save"].includes(input.action))
      return fail("Разрешите cookie и откройте ссылку заново");
    const guest =
      "guest:" +
      createHash("sha256")
        .update(key + ":" + input.token)
        .digest("hex");
    const result = await review(input, store, user, guest, profiles);
    const response = NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
    if (!cookie && input.action === "open")
      response.cookies.set("review360", key, {
        httpOnly: true,
        sameSite: "lax",
        secure: req.nextUrl.protocol === "https:",
        maxAge: 31536000,
        path: "/api/review",
      });
    return response;
  } catch (e) {
    if (e instanceof ReviewError) return fail(e.message);
    const message = (e as Error)?.message;
    if (message === "duplicate") return fail("Ответ уже отправлен", 409);
    if (message === "closed") return fail("Приём ответов завершён", 409);
    if (message === "changed")
      return fail("Статус изменился. Обновите страницу.", 409);
    return fail(
      "Не удалось выполнить запрос. Проверьте подключение и миграцию 012.",
      500,
    );
  }
}
