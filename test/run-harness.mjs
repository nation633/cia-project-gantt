// Local harness: renders the packaged bundle (.tmp/drop, produced by `pbiviz package`) with
// column-based and measure-based table dataViews. Needs puppeteer-core + Chrome.
//   PUPPETEER=/path/to/node_modules/puppeteer-core  CHROME=/usr/bin/google-chrome node test/run-harness.mjs
import { createRequire } from "module";
import path from "path";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || "puppeteer-core");
const here = path.dirname(fileURLToPath(import.meta.url));

const col = (role, name, measure = false) => ({ displayName: name, queryName: name, roles: { [role]: true }, isMeasure: measure });
const ROLE_NAMES = { task: "Project Name", startDate: "Date Received", endDate: "Business Deadline", status: "Status_1", category: "Team", owner: "Analyst Name", plannedReview: "Internal Review Date", taskCompleted: "Date Completed" };
const D = (y, m, d) => new Date(y, m - 1, d);
const base = [
  ["Alpha rollout", D(2026, 11, 2), D(2026, 12, 18), "In Progress", "Team A", "Thandi", D(2026, 12, 8), null],
  ["Bravo report", D(2026, 10, 5), D(2026, 11, 20), "Testing", "Team A", "Kabelo", null, null],
  ["Charlie fix", D(2026, 9, 14), D(2026, 10, 30), "Completed", "Team B", "Ayesha", null, D(2026, 10, 28)],
  ["Delta audit", D(2026, 11, 16), D(2027, 1, 15), "In Progress", "Team B", "Thandi", D(2026, 12, 20), null],
];
const excel = d => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) + 25569;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ymd = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
const orNull = (v, f) => v === null ? null : f(v);

function scenario(name, conv, measure) {
  const roles = ["task", "startDate", "endDate", "status", "category", "owner", "plannedReview", "taskCompleted"];
  const columns = roles.map(r => col(r, ROLE_NAMES[r] ?? r, measure.has(r)));
  const rows = base.map(b => { const [t, s, e, st, c, o, pr, tc] = b; const v = { task: t, startDate: s, endDate: e, status: st, category: c, owner: o, plannedReview: pr, taskCompleted: tc };
    return roles.map(r => conv[r] ? orNull(v[r], conv[r]) : v[r]); });
  return { name, columns, rows };
}
const scenarios = [
  scenario("A columns (Date objects, text columns)", {}, new Set()),
  scenario("B measures (dates as ISO text, text measures)", { startDate: iso, endDate: iso, plannedReview: iso, taskCompleted: iso }, new Set(["task", "startDate", "endDate", "status", "category", "owner", "plannedReview", "taskCompleted"])),
  scenario("C measures (Excel serial numbers)", { startDate: excel, endDate: excel, plannedReview: excel, taskCompleted: excel }, new Set(["startDate", "endDate", "plannedReview", "taskCompleted"])),
  scenario("D measures (epoch ms start, yyyymmdd end)", { startDate: d => d.getTime(), endDate: ymd, plannedReview: d => d.getTime(), taskCompleted: ymd }, new Set(["startDate", "endDate", "plannedReview", "taskCompleted"])),
  scenario("E mixed (date columns as text, numeric task id)", { startDate: iso, endDate: iso, task: (_t) => 1001 }, new Set()),
];
const noEnd = scenario("F missing End Date role", {}, new Set()); noEnd.columns = noEnd.columns.filter(c => !c.roles.endDate); noEnd.rows = noEnd.rows.map(r => r.filter((_, i) => i !== 2));
const badRows = scenario("G rows with blank / garbage dates are skipped", {}, new Set()); badRows.rows[1][1] = null; badRows.rows[2][2] = "not a date";

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"], headless: "new" });
const page = await browser.newPage();
const pageErrors = []; page.on("pageerror", e => pageErrors.push(String(e))); page.on("console", m => { if (m.type() === "error") pageErrors.push(m.text()); });
await page.goto("file://" + path.join(here, "harness.html"));
let fail = 0; const ok = (c, msg) => { console.log((c ? "PASS " : "FAIL ") + msg); if (!c) fail++; };
const out = {};
for (const s of [...scenarios, noEnd, badRows]) {
  const r = await page.evaluate((c, rows) => window.render(c, rows), s.columns, s.rows);
  out[s.name] = r;
  console.log(`\n== ${s.name}: rows=${r.rowCount} kpis=${r.kpis} selects=${r.selects} legend=${r.legend} empty=${JSON.stringify(r.empty)}`);
}
const norm = t => t.split("\n").slice(1).join("|").replace(/^Task:.*$/m, ""); // skip the task-name line
const A = out[scenarios[0].name];
for (const s of scenarios) { const r = out[s.name];
  ok(r.rowCount === 4 && r.kpis === 4 && r.selects === 3 && !r.empty, `${s.name}: renders 4 tasks, KPI cards and filters`);
  ok(r.tooltips.every((t, i) => t.split("\n").slice(1).join("|") === A.tooltips[i].split("\n").slice(1).join("|")), `${s.name}: dates/owners identical to column-based render`); }
ok(out[noEnd.name].rowCount === 0 && /End Date/.test(out[noEnd.name].empty || ""), "F: missing End Date shows a helpful message");
ok(out[badRows.name].rowCount === 2, "G: rows with blank/garbage dates are skipped, others render");
ok(pageErrors.length === 0, "no console/page errors " + JSON.stringify(pageErrors));
await browser.close();
console.log(fail ? `\n${fail} FAILED` : "\nALL PASSED");
process.exit(fail ? 1 : 0);
