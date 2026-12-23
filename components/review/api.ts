import type { Request360 } from "@/lib/review/service";
export type Preview = "admin" | "employee" | "guest" | undefined;
export async function request<T>(
  preview: Preview,
  body: Request360,
): Promise<T> {
  const response = await fetch("/api/review", {
    method: "POST",
    keepalive: body.action === "save" && JSON.stringify(body).length < 15000,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, preview }),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
