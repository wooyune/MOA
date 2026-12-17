// node_modules/.bin/jiti lib/records/search.test.ts
import { playInPeriod } from "./search";
const y = { date: "2026-01-01", date_precision: "year" as const };
const m = { date: "2026-03-01", date_precision: "month" as const };
const d = { date: "2026-01-15", date_precision: "day" as const };
const checks: [string, boolean, boolean][] = [
  ["year in Jan", playInPeriod(y, "2026-01-01", "2026-01-31"), false],
  ["year in 2026", playInPeriod(y, "2026-01-01", "2026-12-31"), true],
  ["year open from", playInPeriod(y, "2026-01-01", null), true],
  ["month in Mar", playInPeriod(m, "2026-03-01", "2026-03-31"), true],
  ["month in Jan-Feb", playInPeriod(m, "2026-01-01", "2026-02-28"), false],
  ["day in Jan", playInPeriod(d, "2026-01-01", "2026-01-31"), true],
  ["no filter", playInPeriod({ date: null, date_precision: "unknown" }, null, null), true],
];
let bad = 0;
for (const [n, got, want] of checks) if (got !== want) { bad++; console.log("FAIL", n, got); }
console.log(bad ? "failed" : "period ok");
