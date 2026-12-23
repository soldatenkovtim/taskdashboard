import type { LinkInfo } from "./model";

// Count external submissions only. A completed self-assessment cannot unlock a group.
export function activity(target: string, link: LinkInfo) {
  const counts = new Map<string, number>();
  function add(day: string) {
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  for (const day of link.dates) add(day);
  let started = link.guests;
  for (const [actor, time] of Object.entries(link.progress)) {
    if (actor === target) continue;
    if (!time) {
      started++;
      continue;
    }
    add(new Date(Date.parse(time) + 10800000).toISOString().slice(0, 10));
  }
  const days = Array.from(counts.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return {
    days,
    started,
    received: days.reduce((n, [, count]) => n + count, 0),
    self: !!link.progress[target],
  };
}
