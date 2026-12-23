import Survey from "@/components/review/survey";
import { devPreviewEnabled } from "@/lib/dev-preview";
export const metadata = {
  title: "Оценка 360° · Контур",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ demo?: string }>;
}) {
  const demo = (await searchParams).demo;
  return (
    <main className="r360 public360">
      <Survey
        token={(await params).token}
        preview={devPreviewEnabled() && demo ? "guest" : undefined}
      />
    </main>
  );
}
