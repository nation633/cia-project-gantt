// Local harness: renders the packaged bundle (.tmp/drop, produced by `pbiviz package`) in headless Chrome
// with column- and measure-based table dataViews, format pane objects and persisted state.
//   PUPPETEER=/path/to/node_modules/puppeteer-core  CHROME=/usr/bin/google-chrome  node test/run-harness.mjs [screenshotDir]
import { createRequire } from "module";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || "puppeteer-core");
const here = path.dirname(fileURLToPath(import.meta.url));
const shotDir = process.argv[2] || path.join(here, "screenshots");
fs.mkdirSync(shotDir, { recursive: true });

const ROLES = ["task", "startDate", "endDate", "status", "category", "owner", "requestor", "plannedReview", "reviewCompleted", "taskCompleted", "reviewId", "priority"];
const NAMES = { task: "Project Name", startDate: "Date Received", endDate: "Business Deadline", status: "Status_1", category: "Team", owner: "Analyst Name", requestor: "Requestor", plannedReview: "Internal Review Date", reviewCompleted: "internal Review", taskCompleted: "Date Completed", reviewId: "projectname", priority: "Priority Level" };
const today = new Date(); today.setHours(0, 0, 0, 0);
const D = (offsetDays) => new Date(today.getTime() + offsetDays * 86400000);
// [task, startOffset, endOffset, status, team, owner, plannedReviewOffset, reviewDoneOffset, doneOffset, priority]
const SPEC = [
  ["Quarterly sales pack refresh", -20, 18, "In Progress", "Sales Analytics", "Thandi M.", 4, null, null, "High"],
  ["Regional pipeline dashboard rebuild with drill-through and bookmarks", -45, -5, "In Progress", "Sales Analytics", "Kabelo D.", -15, -12, null, "High"],
  ["Customer churn model", -60, 10, "Testing", "Data Science", "Ayesha K.", -3, null, null, "Medium"],
  ["Partner scorecard", -120, -80, "Completed", "Sales Analytics", "Thandi M.", -95, -93, -82, "Low"],
  ["Forecast accuracy review", -10, 40, "In Progress", "Finance BI", "Lebo N.", 20, null, null, "Medium"],
  ["Budget variance report", -200, -150, "Completed", "Finance BI", "Sipho Z.", -170, -168, -152, "Low"],
  ["Data quality checks", -30, 5, "Testing", "Data Science", "Kabelo D.", -8, -7, null, "High"],
  ["Archive legacy reports", -260, -230, "Terminated", "Finance BI", "Sipho Z.", null, null, null, "Low"],
  ["Executive KPI tiles", 5, 60, "Parking Lot", "Sales Analytics", "Ayesha K.", 30, null, null, "Medium"],
  ["Cost centre mapping", -75, -35, "Completed", "Finance BI", "Lebo N.", -50, -48, -36, "Medium"],
];
const rows = SPEC.map(s => ({ values: [s[0], D(s[1]), D(s[2]), s[3], s[4], s[5], "Ops desk", s[6] === null ? null : D(s[6]), s[7] === null ? null : D(s[7]), s[8] === null ? null : D(s[8]), "IR-" + s[0].slice(0, 3).toUpperCase(), s[9]] }));
const columns = (measure) => ROLES.map(r => ({ displayName: NAMES[r], queryName: NAMES[r], roles: { [r]: true }, isMeasure: measure.has(r), type: { dateTime: ["startDate", "endDate", "plannedReview", "reviewCompleted", "taskCompleted"].includes(r) && !measure.has(r) } }));
const iso = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null;
const measureRows = rows.map(r => ({ values: r.values.map(v => v instanceof Date ? iso(v) : v) }));
const overlapCount = (fromOff, toOff) => SPEC.filter(s => !(s[2] < fromOff || s[1] > toOff)).length;
const monthsAgo = n => { const t = new Date(today); const day = t.getDate(); t.setDate(1); t.setMonth(t.getMonth() - n); const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); t.setDate(Math.min(day, last)); return Math.round((t - today) / 86400000); };

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox", "--font-render-hinting=none"], headless: "new" });
const page = await browser.newPage();
await page.setViewport({ width: 1240, height: 680 });
const pageErrors = []; page.on("pageerror", e => pageErrors.push(String(e))); page.on("console", m => { if (m.type() === "error") pageErrors.push(m.text()); });
await page.goto("file://" + path.join(here, "harness.html"));
let fail = 0; const ok = (c, msg) => { console.log((c ? "PASS " : "FAIL ") + msg); if (!c) fail++; };
const render = (cols, rs, objects, viewport) => page.evaluate((c, r, o, v) => {
  const fix = x => x.map(row => ({ ...row, values: row.values.map(val => (val && typeof val === "object" && val.__d) ? new Date(val.__d) : val) }));
  return window.render(c, fix(r), o, v);
}, cols, rs.map(r => ({ ...r, values: r.values.map(v => v instanceof Date ? { __d: v.getTime() } : v) })), objects || {}, viewport);
const inspect = () => page.evaluate(() => window.inspect());
const shot = async (name) => { const el = await page.$("#host"); await el.screenshot({ path: path.join(shotDir, name) }); console.log("  screenshot " + path.join(shotDir, name)); };
const wait = ms => new Promise(r => setTimeout(r, ms));

// 1. Default
let r = await render(columns(new Set()), rows);
ok(r.rowCount === SPEC.length, `default renders ${SPEC.length} tasks (got ${r.rowCount})`);
ok(!r.hasTitle, "no in-visual title / subtitle");
ok(r.filterBar && r.rangeValue === "all", "filter bar shown with 'All dates'");
ok(r.minFont >= 10, `all text >= 10px (min ${r.minFont})`);
ok(r.fontFamilies.every(f => f === "Calibri"), "default font family Calibri: " + r.fontFamilies.join(","));
ok(r.headers.slice(0, 4).map(h => h.text).join("|") === "Project / Task|Owner|Status|Days", "default columns " + r.headers.slice(0, 4).map(h => h.text).join("|"));
ok(r.gridDividerX === 420, "grid width = sum of default widths (420): " + r.gridDividerX);
await shot("01_default.png");

// 2. Measures (ISO text dates)
r = await render(columns(new Set(ROLES)), measureRows);
ok(r.rowCount === SPEC.length, "measure-based (text dates) renders all tasks");

// 3. Narrow & wide columns from the format pane
r = await render(columns(new Set()), rows, { columns: { taskWidth: 110, ownerWidth: 60, statusWidth: 70, daysWidth: 40 } });
ok(r.gridDividerX === 280, "narrow columns: grid width 280 (" + r.gridDividerX + ")");
await shot("02_columns_narrow.png");
r = await render(columns(new Set()), rows, { columns: { taskWidth: 340, ownerWidth: 110, statusWidth: 110, daysWidth: 60, requestorShow: true, priorityShow: true, endShow: true, priorityOrder: 2 } });
ok(r.headers.map(h => h.text).slice(0, 2).join("|") === "Project / Task|Priority", "column order honoured (Priority 2nd)");
ok(r.gridDividerX === 340 + 110 + 110 + 60 + 90 + 70 + 80, "wide columns incl. extra columns: " + r.gridDividerX);
await shot("03_columns_wide.png");
r = await render(columns(new Set()), rows, { columns: { widthMode: "fixed", gridWidth: 300 } });
ok(Math.abs(r.gridDividerX - 300) <= 1, "fixed total width scales columns to 300: " + r.gridDividerX);

// 4. Drag to resize (persisted)
r = await render(columns(new Set()), rows);
const handle = await page.$(".cia-head rect.cia-resize");
const bb = await handle.boundingBox();
await page.mouse.move(bb.x + bb.width / 2, bb.y + 10); await page.mouse.down(); await page.mouse.move(bb.x + 80, bb.y + 10, { steps: 5 }); await page.mouse.up();
await wait(150); r = await inspect();
const p = r.persisted.find(x => x.merge && x.merge[0].objectName === "columns");
ok(p && p.merge[0].properties.taskWidth >= 270, "drag resize persisted taskWidth=" + (p && p.merge[0].properties.taskWidth));
ok(r.gridDividerX >= 490, "grid widened after drag: " + r.gridDividerX);

// 5. Past 3 months via the dropdown (persisted)
r = await render(columns(new Set()), rows);
await page.select(".cia-filterbar select", "past3"); await wait(150); r = await inspect();
const exp3 = overlapCount(monthsAgo(3), 0);
ok(r.rowCount === exp3, `past 3 months shows ${exp3} overlapping tasks (got ${r.rowCount})`);
ok(r.persisted.some(x => x.merge[0].objectName === "dateFilter" && x.merge[0].properties.rangeMode === "past3"), "past3 persisted to dateFilter.rangeMode");
ok(r.rangeValue === "past3" && r.dateInputs[0] === iso(new Date(today.getTime() + monthsAgo(3) * 86400000)), "From date shows today - 3 months: " + r.dateInputs.join(" .. "));
await shot("04_filter_past3.png");
await page.select(".cia-filterbar select", "past6"); await wait(150); r = await inspect();
ok(r.rowCount === overlapCount(monthsAgo(6), 0), `past 6 months shows ${overlapCount(monthsAgo(6), 0)} tasks (got ${r.rowCount})`);

// 6. Custom range typed into the date inputs
r = await render(columns(new Set()), rows);
const setDate = async (idx, value) => page.evaluate((i, v) => { const inp = document.querySelectorAll(".cia-fb-date")[i]; inp.value = v; inp.dispatchEvent(new Event("change")); }, idx, value);
await setDate(0, iso(D(-130))); await wait(100); await setDate(1, iso(D(-60))); await wait(150); r = await inspect();
ok(r.rangeValue === "custom" && r.rowCount === overlapCount(-130, -60), `custom range -130..-60 days shows ${overlapCount(-130, -60)} (got ${r.rowCount})`);
await shot("05_filter_custom.png");
// Persisted custom range restored on a fresh render
r = await render(columns(new Set()), rows, { dateFilter: { rangeMode: "custom", rangeStart: iso(D(-130)), rangeEnd: iso(D(-60)) } });
ok(r.rowCount === overlapCount(-130, -60) && r.dateInputs[0] === iso(D(-130)), "persisted custom range restored");

// 7. Large fonts + clamping below 10
r = await render(columns(new Set()), rows, { grid: { rowFontSize: 16, headerFontSize: 15, groupFontSize: 16, rowFontFamily: "Segoe UI" }, timeline: { axisFontSize: 14 }, dataLabels: { labelFontSize: 13 }, legend: { legendFontSize: 14 }, dateFilter: { filterFontSize: 14 }, layout: { rowHeight: 20 } });
ok(r.maxFont >= 16 && Math.min(...r.rowHeights) >= 26, "large font: rows grow to fit (min row " + Math.min(...r.rowHeights) + ")");
await shot("06_large_font.png");
r = await render(columns(new Set()), rows, { grid: { rowFontSize: 6, headerFontSize: 4 }, legend: { legendFontSize: 7 }, dateFilter: { filterFontSize: 5 }, dataLabels: { labelFontSize: 3 }, kpis: { kpiLabelFontSize: 2, valueFontSize: 4 } });
ok(r.minFont >= 10, "font sizes below 10 are clamped to 10 (min " + r.minFont + ")");

// 8. Word wrap
r = await render(columns(new Set()), rows, { columns: { taskOverflow: "wrap", taskWidth: 150 } });
ok(Math.max(...r.rowHeights) > Math.min(...r.rowHeights), "word wrap makes long task rows taller");
await shot("07_wrap.png");

// 9. fx bar colour from a rule result on the row
const fxRows = rows.map((x, i) => i === 0 ? { ...x, objects: { statusColors: { barOverride: { solid: { color: "#123456" } } } } } : x);
r = await render(columns(new Set()), fxRows);
ok(r.barFills.includes("#123456"), "fx rule colour applied to the bar");

// 10. Diagnostics
r = await render(columns(new Set()), rows.map(x => ({ values: x.values.map((v, i) => i === 1 ? "not a date" : v) })));
ok(r.rowCount === 0 && /could not be read as dates/.test(r.empty || ""), "diagnostic for unreadable dates: " + (r.empty || "").slice(0, 80));
r = await render(columns(new Set()).filter(c => !c.roles.endDate), rows.map(x => ({ values: x.values.filter((_, i) => i !== 2) })));
ok(/End Date/.test(r.empty || ""), "missing End Date message");
// Date hierarchy (Year/Quarter/Month/Day levels bound to Start)
const hierCols = [...columns(new Set()).filter(c => !c.roles.startDate), ...["Year", "Quarter", "Month", "Day"].map(n => ({ displayName: n, queryName: "Start." + n, roles: { startDate: true }, type: { text: n === "Month" || n === "Quarter", numeric: n === "Year" || n === "Day" } }))];
const hierRows = rows.map(x => { const s = x.values[1]; const v = x.values.filter((_, i) => i !== 1); return { values: [...v, s.getFullYear(), "Qtr " + (Math.floor(s.getMonth() / 3) + 1), s.toLocaleString("en-US", { month: "long" }), s.getDate()] }; });
r = await render(hierCols, hierRows);
ok(r.rowCount === SPEC.length, "date hierarchy on Start is rebuilt into dates");

ok(pageErrors.length === 0 && r.errors.length === 0, "no console/page errors " + JSON.stringify(pageErrors));
await browser.close();
console.log(fail ? `\n${fail} FAILED` : "\nALL PASSED");
process.exit(fail ? 1 : 0);
