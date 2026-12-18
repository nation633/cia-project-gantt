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

const ROLES = ["task", "startDate", "endDate", "status", "category", "owner", "requestor", "plannedReview", "reviewCompleted", "taskCompleted", "reviewId", "priority", "teamManager"];
const NAMES = { task: "Project Name", startDate: "Date Received", endDate: "Business Deadline", status: "Status_1", category: "Team", owner: "Analyst Name", requestor: "Requestor", plannedReview: "Internal Review Date", reviewCompleted: "internal Review", taskCompleted: "Date Completed", reviewId: "projectname", priority: "Priority Level", teamManager: "Team Manager" };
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
  ["Hotfix", -3, -2, "In Progress", "Sales Analytics", "Kabelo D.", null, null, null, "High"],
  ["Invoice reconciliation with a very long project name that must be truncated", -9, -1, "In Progress", "Finance BI", "Sipho Z.", -6, -5, null, "High"],
  ["Vendor audit (very late)", -150, -90, "In Progress", "Finance BI", "Lebo N.", -120, null, null, "Medium"],
  ["Release checklist", -2, 2, "Testing", "Data Science", "Ayesha K.", -1, 0, null, "Low"],
  ["Cost centre mapping", -75, -35, "Completed", "Finance BI", "Lebo N.", -50, -48, -36, "Medium"],
];
const REQUESTORS = ["Lerato M.", "Priya N.", "Lerato M.", "Sam K.", "Priya N.", "Sam K.", "Lerato M.", "Sam K.", "Priya N.", "Lerato M.", "Sam K.", "Priya N.", "Lerato M.", "Sam K."];
const rows = SPEC.map((s, i) => ({ values: [s[0], D(s[1]), D(s[2]), s[3], s[4], s[5], REQUESTORS[i], s[6] === null ? null : D(s[6]), s[7] === null ? null : D(s[7]), s[8] === null ? null : D(s[8]), "IR-" + s[0].slice(0, 3).toUpperCase(), s[9], ["Nomsa P.", "Ravi S."][i % 2]] }));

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
ok(r.headers.slice(0, 5).map(h => h.text).join("|") === "Project / Task|Owner|Status|Days|Requestor", "default columns " + r.headers.slice(0, 5).map(h => h.text).join("|"));
ok(r.gridDividerX === 654, "grid width = sum of default widths incl. Requestor (654): " + r.gridDividerX);
await shot("01_default.png");

// 2. Measures (ISO text dates)
r = await render(columns(new Set(ROLES)), measureRows);
ok(r.rowCount === SPEC.length, "measure-based (text dates) renders all tasks");

// 3. Narrow & wide columns from the format pane
r = await render(columns(new Set()), rows, { columns: { taskWidth: 110, ownerWidth: 60, statusWidth: 70, daysWidth: 40, requestorShow: false } });
ok(r.gridDividerX === 280, "narrow columns: grid width 280 (" + r.gridDividerX + ")");
await shot("02_columns_narrow.png");
r = await render(columns(new Set()), rows, { columns: { taskWidth: 340, ownerWidth: 110, statusWidth: 110, daysWidth: 60, requestorShow: true, priorityShow: true, endShow: true, priorityOrder: 2 } });
ok(r.headers.map(h => h.text).slice(0, 2).join("|") === "Project / Task|Priority", "column order honoured (Priority 2nd)");
ok(r.gridDividerX === 340 + 110 + 110 + 60 + 110 + 80 + 100, "wide columns incl. extra columns: " + r.gridDividerX);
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

// 7. Large fonts (Text sizes card) + clamping below 10
r = await render(columns(new Set()), rows, { textSizes: { rowFontSize: 16, headerFontSize: 15, groupFontSize: 16, axisFontSize: 14, dataLabelFontSize: 13, legendFontSize: 14, filterFontSize: 14, kpiValueFontSize: 30 }, grid: { rowFontFamily: "Segoe UI" }, layout: { rowHeight: 20 } });
ok(r.maxFont >= 16 && Math.min(...r.rowHeights) >= 26, "large font: rows grow to fit (min row " + Math.min(...r.rowHeights) + ")");
await shot("06_large_font.png");
r = await render(columns(new Set()), rows, { textSizes: { rowFontSize: 6, headerFontSize: 4, legendFontSize: 7, filterFontSize: 5, dataLabelFontSize: 3, kpiLabelFontSize: 2, kpiValueFontSize: 4, overdueFontSize: 2, markerLabelFontSize: 1, axisFontSize: 2, groupFontSize: 3 } });
ok(r.minFont >= 10, "font sizes below 10 are clamped to 10 (min " + r.minFont + ")");

// 7b. Row height adapts to bar height / padding / row font
r = await render(columns(new Set()), rows);
ok(Math.min(...r.rowHeights) === 36, "default row height 36 (bar 22 + 2x7 padding): " + Math.min(...r.rowHeights));
r = await render(columns(new Set()), rows, { layout: { barHeight: 34, rowPadding: 8, rowHeight: 30 } });
ok(Math.min(...r.rowHeights) === 50, "row height grows with bar height (34 + 16 = 50): " + Math.min(...r.rowHeights));
r = await render(columns(new Set()), rows, { layout: { rowPadding: 14 } });
ok(Math.min(...r.rowHeights) === 50, "row height grows with row padding (22 + 28 = 50): " + Math.min(...r.rowHeights));

// 7c. Filters: bigger, Team Manager shown when bound and hidden otherwise
r = await render(columns(new Set()), rows);
const fb = await page.evaluate(() => { const c = [...document.querySelectorAll(".cia-filterbar select")]; return { n: c.length, h: Math.min(...c.map(e => e.getBoundingClientRect().height)), fs: parseFloat(getComputedStyle(c[0]).fontSize), labels: [...document.querySelectorAll(".cia-fb-field label")].map(l => l.textContent) }; });
ok(fb.labels.join("|") === "Team|Team Manager|Requestor|Analyst|Status", "filters: " + fb.labels.join("|"));
ok(fb.h >= 30 && fb.fs >= 13, `filter controls >= 30px tall / 13px font (${fb.h}px, ${fb.fs}px)`);
await page.evaluate(() => { const sel = document.querySelectorAll(".cia-fb-field select")[1]; sel.value = "Nomsa P."; sel.dispatchEvent(new Event("change")); }); await wait(150); r = await inspect();
ok(r.rowCount > 0 && r.rowCount < SPEC.length, "Team Manager filter narrows rows (" + r.rowCount + ")");
const tmIdx = ROLES.indexOf("teamManager");
r = await render(columns(new Set()).filter(c => !c.roles.teamManager), rows.map(x => ({ values: x.values.filter((_, i) => i !== tmIdx) })));
const fb2 = await page.evaluate(() => [...document.querySelectorAll(".cia-fb-field label")].map(l => l.textContent));
ok(fb2.join("|") === "Team|Requestor|Analyst|Status", "Team Manager filter hidden when unbound: " + fb2.join("|"));
r = await render(columns(new Set()), rows, { textSizes: { filterFontSize: 18 } });
const fb3 = await page.evaluate(() => { const e = document.querySelector(".cia-filterbar select"); return [parseFloat(getComputedStyle(e).fontSize), e.getBoundingClientRect().height]; });
ok(fb3[0] === 18 && fb3[1] >= 34, "Filter font size setting applies (18px -> height " + fb3[1] + ")");

// 7e. Requestor column + filter (AND with other filters); hidden when unbound or empty
r = await render(columns(new Set()), rows);
ok(r.headers.some(h => h.text === "Requestor"), "Requestor column is shown by default when bound");
await shot("08_requestor_column.png");
const reqCount = REQUESTORS.filter(v => v === "Lerato M.").length;
await page.evaluate(() => {
  const lab = [...document.querySelectorAll(".cia-fb-field label")].find(l => l.textContent === "Requestor");
  const sel = lab.parentElement.querySelector("select");
  sel.value = "Lerato M.";
  sel.dispatchEvent(new Event("change"));
});
await wait(150); r = await inspect();
ok(r.rowCount === reqCount, "Requestor filter shows only Lerato M. rows (" + r.rowCount + " vs " + reqCount + ")");
await shot("09_requestor_filter.png");
// AND with date range: start from All dates + requestor, then apply past 3 months via the first select
await page.select(".cia-filterbar select", "past3"); await wait(150); r = await inspect();
const reqPast3 = SPEC.filter((s, i) => REQUESTORS[i] === "Lerato M." && !(s[2] < monthsAgo(3) || s[1] > 0)).length;
ok(r.rowCount === reqPast3, "Requestor AND Past 3 months shows " + reqPast3 + " (got " + r.rowCount + ")");
const reqIdx = ROLES.indexOf("requestor");
r = await render(columns(new Set()).filter(c => !c.roles.requestor), rows.map(x => ({ values: x.values.filter((_, i) => i !== reqIdx) })));
ok(!r.headers.some(h => h.text === "Requestor"), "Requestor column hidden when unbound");
const fbReq = await page.evaluate(() => [...document.querySelectorAll(".cia-fb-field label")].map(l => l.textContent));
ok(!fbReq.includes("Requestor") && fbReq.includes("Team Manager"), "Requestor filter hidden when unbound: " + fbReq.join("|"));
const emptyReq = rows.map(x => ({ values: x.values.map((v, i) => i === reqIdx ? null : v) }));
r = await render(columns(new Set()), emptyReq);
ok(!r.headers.some(h => h.text === "Requestor"), "Requestor column hidden when every value is blank");
const fbEmpty = await page.evaluate(() => [...document.querySelectorAll(".cia-fb-field label")].map(l => l.textContent));
ok(!fbEmpty.includes("Requestor"), "Requestor filter hidden when every value is blank: " + fbEmpty.join("|"));

// 7d. Labels: no overlaps, nothing outside the chart, overdue pill visible on every overdue task
const overlapReport = () => page.evaluate(() => {
  const host = document.querySelector(".cia-body"); const hb = host.getBoundingClientRect();
  const out = { overlaps: [], clipped: [], overdueRows: 0, overdueWithPill: 0, pills: [] };
  host.querySelectorAll("g.cia-row").forEach(row => {
    const g = row.querySelector("g[clip-path]"); if (!g) return;
    const hit = row.querySelector("rect.cia-hit"); const tip = hit.querySelector("title").textContent;
    const rowTop = hit.getBoundingClientRect().top;
    const ownText = t => (t.firstChild && t.firstChild.nodeType === 3 ? t.firstChild.nodeValue : "");
    const texts = [...g.querySelectorAll("text")].filter(t => ownText(t).trim() && ownText(t) !== "\u2713");
    const boxes = texts.map(t => ({ t: ownText(t), r: t.getBoundingClientRect(), bb: t.getBBox() }));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].r, b = boxes[j].r;
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.overlaps.push([tip.split("\n")[0], boxes[i].t, boxes[j].t]);
    }
    const cr = document.querySelector("#cia-tl-clip rect"); const cl = +cr.getAttribute("x"), crr = cl + +cr.getAttribute("width");
    boxes.forEach(b => { if (b.bb.x + b.bb.width > crr + 0.5 || b.bb.x < cl - 0.5) out.clipped.push([tip.split("\n")[0], b.t]); });
    if (/\nOverdue: /.test(tip)) { out.overdueRows++; const p = boxes.find(b => /overdue|^\d+d$/.test(b.t)); if (p) { out.overdueWithPill++; out.pills.push(p.t); } }
  });
  return out;
});
r = await render(columns(new Set()), rows, undefined, { width: 1240, height: 680 });
let rep = await overlapReport();
ok(rep.overlaps.length === 0, "no overlapping labels (default): " + JSON.stringify(rep.overlaps));
ok(rep.clipped.length === 0, "no label outside the chart area: " + JSON.stringify(rep.clipped));
ok(rep.overdueRows >= 3 && rep.overdueRows === rep.overdueWithPill, `overdue pill on every overdue task (${rep.overdueWithPill}/${rep.overdueRows}): ` + rep.pills.join(", "));
ok(rep.pills.some(t => /^1 day overdue$/.test(t)) || rep.pills.some(t => /^1d/.test(t)), "singular '1 day overdue' handled: " + rep.pills.join(", "));
await shot("10_labels_default.png");
for (const [name, w, h] of [["narrow", 760, 620], ["wide", 1600, 700]]) {
  r = await render(columns(new Set()), rows, { dataLabels: { content: "dates" } }, { width: w, height: h });
  rep = await overlapReport();
  ok(rep.overlaps.length === 0 && rep.clipped.length === 0, `${name} (${w}px, dates labels): no overlaps ${JSON.stringify(rep.overlaps)} / clipped ${JSON.stringify(rep.clipped)}`);
  ok(rep.overdueRows === rep.overdueWithPill, `${name}: overdue pill on every overdue task (${rep.overdueWithPill}/${rep.overdueRows})`);
  await shot("11_labels_" + name + ".png");
}
r = await render(columns(new Set()), rows, { dataLabels: { show: false } });
const nolab = await page.evaluate(() => [...document.querySelectorAll(".cia-body g[clip-path] text")].filter(t => /^\d+%$/.test(t.textContent)).length);
ok(nolab === 0, "data labels toggle off hides them");
r = await render(columns(new Set()), rows);
const withlab = await page.evaluate(() => [...document.querySelectorAll(".cia-body g[clip-path] text")].filter(t => /^\d+%$/.test(t.textContent)).length);
ok(withlab > 0, "data labels shown by default (" + withlab + ")");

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

// 11. Configurable KPI measure cards and independently named deadline / IR tooltip dates.
const enrichedColumns = [...columns(new Set()),
  { displayName: "Open Work", queryName: "Open Work", roles: { kpiMeasure: true }, isMeasure: true, format: "0" },
  { displayName: "Budget", queryName: "Budget", roles: { kpiMeasure: true }, isMeasure: true, format: "$#,##0" },
  { displayName: "Portfolio", queryName: "Portfolio", roles: { tooltips: true } }
];
const enrichedRows = rows.map((x, i) => ({ values: [...x.values, 14, 100 + i, "Portfolio A"] }));
r = await render(enrichedColumns, enrichedRows);
ok(r.kpis.includes("14") && r.kpis.includes("$1,491"), "bound KPI measures render and auto aggregate (constant first, varying sum): " + r.kpis.join("|"));
ok(r.tooltips[0].includes("Deadline:") && r.tooltips[0].includes("IR date:") && r.tooltips[0].includes("Portfolio: Portfolio A"), "tooltip separates Deadline and IR date and includes bound Tooltips fields");
await page.evaluate(() => { window.__tooltipEnabled = true; window.__tooltipCalls = []; });
r = await render(enrichedColumns, enrichedRows);
const tooltipHostCalls = await page.evaluate(() => {
  const hit = document.querySelector(".cia-hit");
  hit.dispatchEvent(new MouseEvent("mouseenter", { clientX: 80, clientY: 100 }));
  hit.dispatchEvent(new MouseEvent("mousemove", { clientX: 90, clientY: 110 }));
  hit.dispatchEvent(new MouseEvent("mouseleave"));
  return window.__tooltipCalls;
});
ok(tooltipHostCalls.map(c => c.type).join("|") === "show|move|hide" && tooltipHostCalls[0].items.some(i => i.displayName === "Deadline") && tooltipHostCalls[0].identities.length === 1, "Power BI tooltip service show/move/hide carries formatted fields and row identity " + JSON.stringify(tooltipHostCalls));
await page.evaluate(() => { window.__tooltipEnabled = false; });
const statusFilter = await page.evaluate(() => {
  const label = [...document.querySelectorAll(".cia-fb-field label")].find(l => l.textContent === "Status");
  const select = label.parentElement.querySelector("select"); select.value = "COMPLETED"; select.dispatchEvent(new Event("change"));
  return true;
});
await wait(100); r = await inspect();
ok(r.rowCount === 3 && r.kpis[3] === "3", "status filter updates timeline and status-count KPI cards together");
r = await render(enrichedColumns, enrichedRows, { tooltips: { showOwner: false, showRequestor: false, showExtraFields: false } });
ok(!r.tooltips[0].includes("Owner:") && !r.tooltips[0].includes("Portfolio:"), "tooltip field visibility controls are applied");

// 12. Dynamic grid columns and searchable multi-select slicers.
const dynamicColumns = columns(new Set()).concat([
  { displayName: "Request Type", queryName: "Requests.RequestType", roles: { additionalColumns: true }, type: { text: true } },
  { displayName: "Source", queryName: "Requests.Source", roles: { additionalColumns: true }, type: { text: true } },
  { displayName: "Region", queryName: "Requests.Region", roles: { slicerFields: true }, type: { text: true } }
]);
const dynamicRows = rows.map((row, i) => ({ values: [...row.values, i % 2 ? "Review" : "New", i % 2 ? "CRM" : "ERP", i % 2 ? "South" : "North"] }));
r = await render(dynamicColumns, dynamicRows);
ok(r.headers.some(h => h.text === "Request Type"), "Additional Columns field well adds its field to the grid");
const dragFrom = await page.$('text.cia-column-header[data-column-key="additional:Requests.RequestType"]');
const dragTo = await page.$('text.cia-column-header[data-column-key="additional:Requests.Source"]');
const fromBox = await dragFrom.boundingBox(), toBox = await dragTo.boundingBox();
await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
await page.mouse.down();
await page.mouse.move(toBox.x + toBox.width - 2, toBox.y + toBox.height / 2, { steps: 5 });
await page.mouse.up();
r = await inspect();
ok(r.headers.findIndex(h => h.text === "Source") < r.headers.findIndex(h => h.text === "Request Type"), "additional columns can be reordered by dragging");
ok(r.persisted.some(change => JSON.stringify(change).includes("__columnOrder")), "dragged column order persists to the report");
ok(await page.$('.cia-fb-multi-trigger[aria-label="Region filter"]') !== null, "Slicer Fields role creates a multi-select filter");
await page.click('.cia-fb-multi-trigger[aria-label="Region filter"]');
ok(await page.$(".cia-fb-search") !== null, "dynamic slicer menu includes value search");
await page.evaluate(() => {
  const option = [...document.querySelectorAll(".cia-fb-option")].find(el => el.textContent.trim() === "South");
  const checkbox = option.querySelector("input"); checkbox.checked = true; checkbox.dispatchEvent(new Event("change", { bubbles: true }));
});
r = await inspect();
const dynamicFilterState = await page.evaluate(() => ({ trigger: document.querySelector('.cia-fb-multi-trigger[aria-label="Region filter"]')?.textContent, options: [...document.querySelectorAll(".cia-fb-option")].map(el => [el.textContent.trim(), el.querySelector("input").checked]) }));
ok(r.rowCount === SPEC.filter((_, i) => i % 2 === 1).length, `multi-select slicer filters task rows (got ${r.rowCount}, ${JSON.stringify(dynamicFilterState)}, ${JSON.stringify(r.dynamicFields)})`);

// 13. Empty tooltip configuration never creates an empty browser tooltip.
const noTooltipFields = { tooltips: { showTask: false, showOwner: false, showRequestor: false, showStatus: false, showStart: false, showDeadline: false, showPlannedReview: false, showReviewCompleted: false, showTaskCompleted: false, showPriority: false, showOverdue: false, showExtraFields: false }, dataLabels: { show: false } };
r = await render(columns(new Set()), rows, noTooltipFields);
const emptyTipTitles = await page.evaluate(() => [...document.querySelectorAll("rect.cia-hit")].filter(hit => hit.querySelector("title")).length);
ok(emptyTipTitles === 0, "no tooltip is rendered when no tooltip fields have content enabled");

ok(pageErrors.length === 0 && r.errors.length === 0, "no console/page errors " + JSON.stringify(pageErrors));
await browser.close();
console.log(fail ? `\n${fail} FAILED` : "\nALL PASSED");
process.exit(fail ? 1 : 0);
