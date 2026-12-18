/*
 *  CIA Project Gantt - reads the Power BI table DataView into task rows.
 *  Date parsing, date-hierarchy handling and diagnostics are ported from the PR070N Gantt (MIT).
 */
"use strict";

import powerbi from "powerbi-visuals-api";

import DataView = powerbi.DataView;
import DataViewMetadataColumn = powerbi.DataViewMetadataColumn;
import DataViewObjects = powerbi.DataViewObjects;
import PrimitiveValue = powerbi.PrimitiveValue;
import ISelectionId = powerbi.visuals.ISelectionId;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;

export const DAY_MS = 86400000;

export interface ColumnData {
    source: DataViewMetadataColumn;
    values: PrimitiveValue[];
}

let dateLocale = "en-US";
/** Day/month order found by scanning the date columns (null = unknown, fall back to the locale). */
let dateOrderOverride: "dmy" | "mdy" | null = null;

function detectDateOrder(cols: (ColumnData | undefined)[]): "dmy" | "mdy" | null {
    for (const c of cols) {
        if (!c) {
            continue;
        }
        for (const v of c.values) {
            if (typeof v === "string") {
                const m = /^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})/.exec(v);
                if (m) {
                    if (+m[1] > 12) {
                        return "dmy";
                    }
                    if (+m[2] > 12) {
                        return "mdy";
                    }
                }
            }
        }
    }
    return null;
}
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function mkDate(y: number, m: number, d: number, h = 0, mi = 0, sec = 0): number | null {
    if (!(y >= 1000 && y <= 9999) || m < 1 || m > 12 || d < 1 || d > 31) {
        return null;
    }
    const dt = new Date(y, m - 1, d, h, mi, sec);
    return dt.getMonth() === m - 1 ? dt.getTime() : null;
}

function monthFromName(n: string): number {
    const i = MONTH_NAMES.indexOf(n.slice(0, 3).toLowerCase());
    return i >= 0 ? i + 1 : 0;
}

/** Parses an optional trailing time such as "13:45", "1:45:10 PM" into milliseconds since midnight. */
function timePart(rest: string | undefined): number {
    if (!rest) {
        return 0;
    }
    const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(AM|PM)?/i.exec(rest);
    if (!m) {
        return 0;
    }
    let h = +m[1];
    if (m[4]) {
        const pm = m[4].toUpperCase() === "PM";
        h = (h % 12) + (pm ? 12 : 0);
    }
    return ((h * 60 + +m[2]) * 60 + (m[3] ? +m[3] : 0)) * 1000;
}

/** US-style month-first dates only for en-US style locales; everything else is read day-first. */
function monthFirstLocale(): boolean {
    if (dateOrderOverride !== null) {
        return dateOrderOverride === "mdy";
    }
    return /^en-(US|PH|CA)$/i.test(dateLocale) || dateLocale.toLowerCase() === "en";
}

/**
 * Converts whatever Power BI delivers for a date field into epoch milliseconds (local time).
 * Handles Date objects, ISO / yyyy/mm/dd / dd/mm/yyyy / "15 Jan 2026" text, yyyymmdd numbers,
 * epoch milliseconds or seconds and Excel / DAX serial numbers.
 */
export function coerceDate(v: PrimitiveValue | null | undefined): number | null {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") {
        return null;
    }
    if (v instanceof Date) {
        const t = v.getTime();
        return isNaN(t) ? null : t;
    }
    if (typeof v === "number") {
        if (!isFinite(v)) {
            return null;
        }
        if (Math.abs(v) >= 1e11) {
            return v;
        }
        if (v >= 1e9) {
            return v * 1000;
        }
        if (Number.isInteger(v) && v >= 19000101 && v <= 21001231) {
            return mkDate(Math.floor(v / 10000), Math.floor(v / 100) % 100, v % 100);
        }
        if (v >= 1 && v < 200000) {
            const d = new Date(1899, 11, 30);
            d.setDate(d.getDate() + Math.floor(v));
            return d.getTime() + Math.round((v - Math.floor(v)) * DAY_MS);
        }
        return null;
    }
    const str = String(v).trim();
    if (!str) {
        return null;
    }
    if (/^-?\d+(\.\d+)?$/.test(str)) {
        if (/^\d{4}$/.test(str)) {
            const y = +str;
            return y >= 1900 && y <= 2200 ? mkDate(y, 1, 1) : null;
        }
        return coerceDate(Number(str));
    }
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(.*))?$/.exec(str);
    if (m) {
        if (m[4] && /(Z|[+-]\d{2}:?\d{2})\s*$/i.test(m[4]) && /^\d{4}-\d{2}-\d{2}T/.test(str)) {
            const t = Date.parse(str);
            if (!isNaN(t)) {
                return t;
            }
        }
        const base = mkDate(+m[1], +m[2], +m[3]);
        return base === null ? null : base + timePart(m[4]);
    }
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[,T\s]+(.*))?$/.exec(str);
    if (m) {
        const a = +m[1];
        const b = +m[2];
        const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
        let d = a;
        let mo = b;
        if (a > 12) {
            d = a;
            mo = b;
        } else if (b > 12) {
            d = b;
            mo = a;
        } else if (monthFirstLocale()) {
            d = b;
            mo = a;
        }
        const base = mkDate(y, mo, d);
        return base === null ? null : base + timePart(m[4]);
    }
    m = /^(?:[A-Za-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?[\s\-/,.]+([A-Za-z]{3,9})\.?[\s\-/,.]+(\d{4})(?:[,T\s]+(.*))?$/.exec(str);
    if (m && monthFromName(m[2])) {
        const base = mkDate(+m[3], monthFromName(m[2]), +m[1]);
        return base === null ? null : base + timePart(m[4]);
    }
    m = /^(?:[A-Za-z]+,?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:[,T\s]+(.*))?$/.exec(str);
    if (m && monthFromName(m[1])) {
        const base = mkDate(+m[3], monthFromName(m[1]), +m[2]);
        return base === null ? null : base + timePart(m[4]);
    }
    m = /^(\d{4})(\d{2})(\d{2})$/.exec(str);
    if (m) {
        return mkDate(+m[1], +m[2], +m[3]);
    }
    if (!/(^|\D)(1[89]|2[01])\d{2}(\D|$)/.test(str)) {
        return null;
    }
    const t = Date.parse(str);
    if (isNaN(t)) {
        return null;
    }
    const y = new Date(t).getFullYear();
    return y >= 1000 && y <= 9999 ? t : null;
}


export function setDateLocale(locale: string | undefined): void {
    dateLocale = locale || "en-US";
}

/** Same as coerceDate, but returns a Date (or undefined). */
export function toDate(v: unknown): Date | undefined {
    const t = coerceDate(v as PrimitiveValue);
    return t === null ? undefined : new Date(t);
}

export interface TaskRow {
    index: number;
    task: string; start: Date; end: Date; status: string; category: string;
    owner: string; teamManager: string; requestor: string; plannedReview?: Date; reviewCompleted?: Date;
    taskCompleted?: Date; reviewId: string; priority: string;
    selectionId?: ISelectionId;
    /** fx (conditional formatting) bar colour for this row, if a rule is set. */
    fxColor?: string;
    kpiValues: { name: string; format?: string; value: number }[];
    tooltipValues: { name: string; value: string }[];
    additionalValues?: Record<string, string>;
    slicerValues?: Record<string, string>;
}

export interface DynamicField { key: string; displayName: string; format?: string; }

export interface ReadResult {
    rows: TaskRow[];
    /** Set when nothing can be drawn: tells the report author why. */
    diagnostic: string | null;
    notes: string[];
    bound: Set<string>;
    skipped: number;
    additionalColumns: DynamicField[];
    slicerFields: DynamicField[];
}

export const ROLE_LABELS: Record<string, string> = {
    task: "Task / Project Name", startDate: "Start Date", endDate: "End Date", status: "Status", category: "Category / Team",
    owner: "Owner / Analyst", teamManager: "Team Manager", requestor: "Requestor", plannedReview: "Planned Internal Review Date",
    reviewCompleted: "Actual Internal Review Completion", taskCompleted: "Actual Task Completion Date",
    reviewId: "Internal Review Identifier", priority: "Priority Level"
};
const DATE_ROLES = ["startDate", "endDate", "plannedReview", "reviewCompleted", "taskCompleted"];

function monthNumber(v: PrimitiveValue | null | undefined): number {
    if (typeof v === "number") {
        return v >= 1 && v <= 12 ? Math.floor(v) : 0;
    }
    if (typeof v === "string") {
        const t = v.trim();
        if (/^\d{1,2}$/.test(t)) {
            const n = +t;
            return n >= 1 && n <= 12 ? n : 0;
        }
        return monthFromName(t);
    }
    return 0;
}

function leadingInt(v: PrimitiveValue | null | undefined): number {
    if (typeof v === "number") {
        return Math.floor(v);
    }
    const m = /\d+/.exec(String(v === null || v === undefined ? "" : v));
    return m ? +m[0] : 0;
}

/**
 * A date field added with "auto date/time" can arrive as several columns (Year, Quarter, Month, Day).
 * Rebuild one date from the levels, or use the typed date column when there is one.
 */
function mergeDateColumns(cols: ColumnData[], notes: string[]): ColumnData {
    const typed = cols.find(c => c.source.type && c.source.type.dateTime);
    if (typed) {
        return typed;
    }
    const byName = (re: RegExp) => cols.find(c => re.test(c.source.displayName || ""));
    const year = byName(/year/i);
    const month = byName(/month/i);
    const day = byName(/^day$|\bday\b/i);
    const quarter = byName(/quarter|qtr/i);
    if (year) {
        const n = year.values.length;
        const values: PrimitiveValue[] = [];
        for (let i = 0; i < n; i++) {
            const y = leadingInt(year.values[i]);
            let m = month ? monthNumber(month.values[i]) : 0;
            if (!m && quarter) {
                const q = leadingInt(quarter.values[i]);
                m = q >= 1 && q <= 4 ? (q - 1) * 3 + 1 : 0;
            }
            const d = day ? leadingInt(day.values[i]) : 1;
            const t = y >= 1000 ? mkDate(y, m || 1, d >= 1 ? d : 1) : null;
            values.push(t === null ? null : new Date(t));
        }
        notes.push((cols[0].source.displayName || "Date") + ": rebuilt from date hierarchy levels. For exact dates, choose the plain date field instead of Date Hierarchy.");
        return { source: cols[0].source, values };
    }
    return cols[cols.length - 1];
}

function mergeTextColumns(cols: ColumnData[]): ColumnData {
    const n = cols[0].values.length;
    const values: PrimitiveValue[] = [];
    for (let i = 0; i < n; i++) {
        const parts = cols.map(c => c.values[i]).filter(v => v !== null && v !== undefined && v !== "").map(v => v instanceof Date ? v.toLocaleDateString(dateLocale) : String(v));
        values.push(parts.length ? parts.join(" \u00B7 ") : null);
    }
    return { source: cols[0].source, values };
}

function describeSample(c: ColumnData | undefined, test: (v: PrimitiveValue) => boolean): string {
    if (!c) {
        return "";
    }
    for (const v of c.values) {
        if (v !== null && v !== undefined && v !== "" && !test(v)) {
            const type = v instanceof Date ? "Date" : typeof v;
            return ` Sample value: "${v instanceof Date ? v.toString() : String(v)}" (${type}).`;
        }
    }
    return "";
}

function mergeObjects(o: unknown): DataViewObjects | undefined {
    if (!o) {
        return undefined;
    }
    if (Array.isArray(o)) {
        const out: { [k: string]: unknown } = {};
        let any = false;
        for (const e of o) {
            if (e && typeof e === "object") {
                for (const k of Object.keys(e)) {
                    out[k] = Object.assign({}, out[k] as object, (e as { [k: string]: unknown })[k] as object);
                    any = true;
                }
            }
        }
        return any ? out as DataViewObjects : undefined;
    }
    return o as DataViewObjects;
}

function objColor(objects: DataViewObjects | undefined, objectName: string, prop: string): string | undefined {
    const o = objects && objects[objectName];
    const v = o ? (o as { [k: string]: unknown })[prop] as { solid?: { color?: string } } | undefined : undefined;
    return v && v.solid && v.solid.color ? v.solid.color : undefined;
}

/** Reads rows from the table mapping; role lookup uses column.roles, so column order and field names don't matter. */
export function readRows(dataView: DataView | undefined, host: IVisualHost): ReadResult {
    const notes: string[] = [];
    const bound = new Set<string>();
    const table = dataView && dataView.table;
    if (!table || !table.columns || !table.columns.length) {
        return { rows: [], diagnostic: null, notes, bound, skipped: 0, additionalColumns: [], slicerFields: [] };
    }
    const tableRows = table.rows || [];
    const all: { [role: string]: ColumnData[] } = {};
    table.columns.forEach((c, j) => {
        const roles = c.roles || {};
        Object.keys(roles).forEach(r => {
            if (roles[r]) {
                bound.add(r);
                (all[r] = all[r] || []).push({ source: c, values: tableRows.map(row => row[j]) });
            }
        });
    });
    const cols: { [role: string]: ColumnData } = {};
    Object.keys(all).forEach(role => {
        const list = all[role];
        if (role === "kpiMeasure" || role === "tooltips" || role === "additionalColumns" || role === "slicerFields") return;
        cols[role] = list.length === 1 ? list[0] : (DATE_ROLES.indexOf(role) >= 0 ? mergeDateColumns(list, notes) : mergeTextColumns(list));
    });
    dateOrderOverride = detectDateOrder(DATE_ROLES.map(r => cols[r]));

    const missing = ["task", "startDate", "endDate"].filter(r => !bound.has(r)).map(r => ROLE_LABELS[r]);
    if (missing.length) {
        return { rows: [], diagnostic: "Add " + missing.join(", ") + " to the field wells (a column or a DAX measure).", notes, bound, skipped: 0, additionalColumns: [], slicerFields: [] };
    }

    const val = (role: string, i: number): PrimitiveValue | undefined => cols[role] ? cols[role].values[i] : undefined;
    const text = (v: PrimitiveValue | undefined, fallback = ""): string => {
        if (v === null || v === undefined || v === "") {
            return fallback;
        }
        return v instanceof Date ? v.toLocaleDateString(dateLocale) : String(v);
    };
    const dynamicFields = (role: "additionalColumns" | "slicerFields"): DynamicField[] => (all[role] || []).map((c, i) => ({
        key: c.source.queryName || `${role}:${c.source.displayName || "Field"}:${i}`,
        displayName: c.source.displayName || c.source.queryName || `${role === "additionalColumns" ? "Additional column" : "Slicer field"} ${i + 1}`,
        format: c.source.format
    }));
    const additionalColumns = dynamicFields("additionalColumns");
    const slicerFields = dynamicFields("slicerFields");
    const rows: TaskRow[] = [];
    let skipped = 0;
    for (let i = 0; i < tableRows.length; i++) {
        const start = toDate(val("startDate", i));
        const end = toDate(val("endDate", i));
        if (!start || !end) {
            skipped++;
            continue;
        }
        const row: TaskRow = {
            index: i,
            task: text(val("task", i), "Untitled task"),
            start: start.getTime() <= end.getTime() ? start : end,
            end: start.getTime() <= end.getTime() ? end : start,
            status: text(val("status", i), "In Progress"),
            category: text(val("category", i), "Ungrouped"),
            owner: text(val("owner", i), "\u2014"),
            teamManager: text(val("teamManager", i), "\u2014"),
            requestor: text(val("requestor", i), "\u2014"),
            plannedReview: toDate(val("plannedReview", i)),
            reviewCompleted: toDate(val("reviewCompleted", i)),
            taskCompleted: toDate(val("taskCompleted", i)),
            reviewId: text(val("reviewId", i), "Internal review"),
            priority: text(val("priority", i), ""),
            kpiValues: (all.kpiMeasure || []).map(c => ({ name: c.source.displayName || c.source.queryName || "Measure", format: c.source.format, value: (c.values[i] === null || c.values[i] === undefined || c.values[i] === "" ? NaN : Number(c.values[i])) })).filter(m => Number.isFinite(m.value)),
            tooltipValues: (all.tooltips || []).map(c => ({ name: c.source.displayName || c.source.queryName || "Field", value: text(c.values[i]) })).filter(f => f.value !== ""),
            additionalValues: Object.fromEntries((all.additionalColumns || []).map((c, j) => [additionalColumns[j].key, text(c.values[i])])),
            slicerValues: Object.fromEntries((all.slicerFields || []).map((c, j) => [slicerFields[j].key, text(c.values[i], "—")])),
            fxColor: objColor(mergeObjects(tableRows[i] ? (tableRows[i] as unknown as { objects?: unknown }).objects : undefined), "statusColors", "barOverride")
        };
        try {
            row.selectionId = host.createSelectionIdBuilder().withTable(table, i).createSelectionId();
        } catch (e) {
            row.selectionId = undefined;
        }
        rows.push(row);
    }

    let diagnostic: string | null = null;
    if (!rows.length) {
        const isDate = (v: PrimitiveValue) => coerceDate(v) !== null;
        const parts: string[] = [];
        if (!tableRows.length) {
            parts.push("The fields are bound but the data returned no rows (check report filters).");
        } else {
            for (const [label, role] of [["Start Date", "startDate"], ["End Date", "endDate"]]) {
                const c = cols[role];
                if (c && !c.values.some(isDate)) {
                    parts.push(`${label} values (${c.source.displayName}) could not be read as dates.` + describeSample(c, isDate));
                }
            }
            if (!parts.length) {
                parts.push(`None of the ${tableRows.length} rows has both a readable Start Date and End Date.`);
            }
            parts.push("Tip: bind the plain date column (not Date Hierarchy), or convert text to a Date type in Power Query.");
        }
        diagnostic = parts.join(" ");
    } else if (skipped) {
        notes.push(`${skipped} row(s) without a readable Start or End date are hidden.`);
    }
    return { rows, diagnostic, notes, bound, skipped, additionalColumns, slicerFields };
}
