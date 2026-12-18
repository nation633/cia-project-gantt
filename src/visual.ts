/*
 *  CIA Project Gantt - Power BI custom visual.
 *  Grid (configurable columns) + timeline, date range filter bar, KPI cards and legend.
 *  Only safe DOM APIs are used (createElement / textContent); no innerHTML.
 */
"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService, formattingSettings } from "powerbi-visuals-utils-formattingmodel";
import "../style/visual.less";

import { readRows, setDateLocale, toDate, TaskRow, DynamicField, DAY_MS } from "./data";
import { VisualSettings, COLUMN_KEYS, ColumnKey, FontSpec, FontStyle, fontSpec, MIN_FONT, DEFAULT_FONT_CSS, TEXT_DARK } from "./settings";

import IVisual = powerbi.extensibility.visual.IVisual;
import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ISelectionId = powerbi.visuals.ISelectionId;
import DataView = powerbi.DataView;

export { coerceDate } from "./data";

const NS = "http://www.w3.org/2000/svg";
type StatusKey = "IN PROGRESS" | "TESTING" | "OVERDUE" | "COMPLETED" | "PARKING LOT" | "TERMINATED";
type RangeMode = "all" | "past3" | "past6" | "custom";
interface RangeState { mode: RangeMode; start: string; end: string; }
interface Column { key: string; header: string; width: number; align: string; configKey?: string; }
interface AdditionalColumnOptions { header?: string; width?: number; order?: number; align?: string; }
interface BodyRow { kind: "group" | "task"; label?: string; count?: number; row?: TaskRow; h: number; lines?: string[]; }

function pad2(n: number): string { return n < 10 ? "0" + n : String(n); }
function isoDate(d: Date): string { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function startOfDay(d: Date): Date { const x = new Date(d.getTime()); x.setHours(0, 0, 0, 0); return x; }
function addMonths(d: Date, n: number): Date { const x = new Date(d.getTime()); const day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n); const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); x.setDate(Math.min(day, last)); return x; }
function isoWeek(d: Date): number {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t.getTime() - y0.getTime()) / DAY_MS + 1) / 7);
}
function daysBetween(a: Date, b: Date): number { return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY_MS); }
function hexToRgb(h: string): [number, number, number] {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((h || "").trim());
    if (!m) return [64, 64, 64];
    let x = m[1];
    if (x.length === 3) x = x.split("").map(c => c + c).join("");
    return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)];
}
function rgbToHex(r: number, g: number, b: number): string { return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join(""); }
/** Mix colour a toward colour b by t (0..1). */
function mixHex(a: string, b: string, t: number): string {
    const A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}
function luminance(h: string): number {
    const c = hexToRgb(h).map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** White text on dark backgrounds, near-black text on light ones (picks the higher contrast). */
function textOn(bg: string): string {
    const L = luminance(bg);
    return (1.05 / (L + 0.05)) >= ((L + 0.05) / (luminance(TEXT_DARK) + 0.05)) ? "#FFFFFF" : TEXT_DARK;
}
function cssFont(f: FontSpec): string { return `${f.italic ? "italic " : ""}${f.bold ? "700 " : "400 "}${f.size}px ${f.family}`; }
function colorOf(c: { value: { value: string } }, fallback: string): string { return c && c.value && c.value.value ? c.value.value : fallback; }

/** Computes the [from, to] window for a range state. Undefined ends are open. */
export function rangeWindow(state: RangeState, today: Date = new Date()): { from?: Date; to?: Date } {
    const t0 = startOfDay(today);
    const eod = new Date(t0.getTime() + DAY_MS - 1);
    if (state.mode === "past3") return { from: addMonths(t0, -3), to: eod };
    if (state.mode === "past6") return { from: addMonths(t0, -6), to: eod };
    if (state.mode === "custom") {
        const from = state.start ? toDate(state.start) : undefined;
        const toRaw = state.end ? toDate(state.end) : undefined;
        const to = toRaw ? new Date(startOfDay(toRaw).getTime() + DAY_MS - 1) : undefined;
        if (from && to && from.getTime() > to.getTime()) return { from: startOfDay(toRaw), to: new Date(from.getTime() + DAY_MS - 1) };
        return { from: from ? startOfDay(from) : undefined, to };
    }
    return {};
}
/** A task is kept when its Start..End overlaps the window. */
export function overlaps(r: { start: Date; end: Date }, w: { from?: Date; to?: Date }): boolean {
    if (w.from && r.end.getTime() < w.from.getTime()) return false;
    if (w.to && r.start.getTime() > w.to.getTime()) return false;
    return true;
}

export class Visual implements IVisual {
    private host: IVisualHost;
    private selectionManager: ISelectionManager;
    private formattingSettingsService: FormattingSettingsService;
    private settings: VisualSettings = new VisualSettings();
    private root: HTMLDivElement;
    private viewport: powerbi.IViewport = { width: 800, height: 500 };
    private locale = "en-US";
    private rows: TaskRow[] = [];
    private diagnostic: string | null = null;
    private notes: string[] = [];
    private hasData = false;
    private fieldFilters: Record<string, string> = { category: "All", teamManager: "All", requestor: "All", owner: "All", status: "All" };
    private bound = new Set<string>();
    private rangeOverride: RangeState | null = null;
    private widthOverride: Record<string, number> = {};
    private drag: { key: string; startX: number; startWidth: number; scale: number } | null = null;
    private columnDrag: { key: string; startX: number; startY: number; active: boolean; targetKey?: string } | null = null;
    private dragFrame = 0;
    private selectedKeys = new Set<string>();
    private bodyScroll = { left: 0, top: 0 };
    private measureCtx: CanvasRenderingContext2D | null = null;
    private measureCache = new Map<string, number>();
    private additionalColumns: DynamicField[] = [];
    private slicerFields: DynamicField[] = [];
    private filterSelections: Record<string, Set<string>> = {};
    private filterSearch: Record<string, string> = {};
    private openFilterKey: string | null = null;
    private dynamicColumnConfig: Record<string, AdditionalColumnOptions> = {};
    private columnOrder: string[] = [];

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.selectionManager = this.host.createSelectionManager();
        this.formattingSettingsService = new FormattingSettingsService();
        this.root = document.createElement("div");
        this.root.className = "cia-gantt";
        options.element.appendChild(this.root);
        this.root.addEventListener("contextmenu", (e: MouseEvent) => {
            this.selectionManager.showContextMenu({}, { x: e.clientX, y: e.clientY });
            e.preventDefault();
        });
        document.addEventListener("mousemove", (e: MouseEvent) => { this.onDragMove(e); this.onColumnDragMove(e); });
        document.addEventListener("mouseup", (e: MouseEvent) => { this.onDragEnd(); this.onColumnDragEnd(e); });
    }

    public update(options: VisualUpdateOptions): void {
        const events = this.host.eventService;
        if (events) events.renderingStarted(options);
        try {
            const dv: DataView | undefined = options.dataViews && options.dataViews[0];
            this.viewport = options.viewport || this.viewport;
            this.locale = this.host.locale || "en-US";
            setDateLocale(this.locale);
            this.settings = this.formattingSettingsService.populateFormattingSettingsModel(VisualSettings, dv);
            const persisted = this.persistedRange();
            if (this.rangeOverride && this.sameRange(this.rangeOverride, persisted)) this.rangeOverride = null;
            const res = readRows(dv, this.host);
            this.rows = res.rows;
            this.diagnostic = res.diagnostic;
            this.notes = res.notes;
            this.bound = res.bound || new Set<string>();
            this.additionalColumns = res.additionalColumns || [];
            this.slicerFields = res.slicerFields || [];
            this.dynamicColumnConfig = this.readAdditionalColumnConfig(this.settings.columns.additionalColumnConfig.value);
            this.hasData = !!(dv && dv.table && dv.table.columns && dv.table.columns.length);
            this.render();
            if (events) events.renderingFinished(options);
        } catch (e) {
            if (events) events.renderingFailed(options, String(e));
            this.renderMessage("The visual could not render: " + String(e));
        }
    }

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        return this.formattingSettingsService.buildFormattingModel(this.settings);
    }

    /* ---------------- state helpers ---------------- */

    private persistedRange(): RangeState {
        const f = this.settings.dateFilter;
        const mode = (f.rangeMode.value && f.rangeMode.value.value as RangeMode) || "all";
        return { mode, start: (f.rangeStart.value || "").trim(), end: (f.rangeEnd.value || "").trim() };
    }
    private readAdditionalColumnConfig(raw: unknown): Record<string, AdditionalColumnOptions> {
        this.columnOrder = [];
        if (typeof raw !== "string") return {};
        try {
            const parsed: unknown = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
            const config = parsed as Record<string, unknown>;
            this.columnOrder = Array.isArray(config.__columnOrder) ? config.__columnOrder.filter((key): key is string => typeof key === "string") : [];
            delete config.__columnOrder;
            return config as Record<string, AdditionalColumnOptions>;
        } catch (_e) { return {}; }
    }
    private persistDynamicColumnConfig(): void {
        const value = JSON.stringify({ ...this.dynamicColumnConfig, __columnOrder: this.columnOrder });
        this.settings.columns.additionalColumnConfig.value = value;
        this.host.persistProperties({ merge: [{ objectName: "columns", selector: null, properties: { additionalColumnConfig: value } }] });
    }
    private currentRange(): RangeState { return this.rangeOverride || this.persistedRange(); }
    private sameRange(a: RangeState, b: RangeState): boolean { return a.mode === b.mode && a.start === b.start && a.end === b.end; }
    private setRange(state: RangeState): void {
        this.rangeOverride = state;
        this.render();
        this.host.persistProperties({ merge: [{ objectName: "dateFilter", selector: null, properties: { rangeMode: state.mode, rangeStart: state.start, rangeEnd: state.end } }] });
    }

    private font(f: FontStyle, size: formattingSettings.NumUpDown, bold?: boolean): FontSpec { return fontSpec(f, size, bold); }
    /** Base text size for messages / notes: the row text size from the Text sizes card. */
    private baseSize(): number { return Math.max(MIN_FONT, Number(this.settings.textSizes.rowFontSize.value) || MIN_FONT); }
    private measure(text: string, f: FontSpec): number {
        const key = cssFont(f) + "|" + text;
        const hit = this.measureCache.get(key);
        if (hit !== undefined) return hit;
        if (!this.measureCtx) { const c = document.createElement("canvas"); this.measureCtx = c.getContext("2d"); }
        let w = text.length * f.size * 0.55;
        if (this.measureCtx) { this.measureCtx.font = cssFont(f); w = this.measureCtx.measureText(text).width; }
        if (this.measureCache.size > 20000) this.measureCache.clear();
        this.measureCache.set(key, w);
        return w;
    }
    private fit(text: string, maxW: number, f: FontSpec): string {
        if (maxW <= 0) return "";
        if (this.measure(text, f) <= maxW) return text;
        let lo = 0, hi = text.length;
        while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (this.measure(text.slice(0, mid) + "\u2026", f) <= maxW) lo = mid; else hi = mid - 1; }
        return lo > 0 ? text.slice(0, lo) + "\u2026" : "";
    }
    private wrap(text: string, maxW: number, f: FontSpec, maxLines = 6): string[] {
        const words = text.split(/\s+/).filter(Boolean);
        const lines: string[] = [];
        let cur = "";
        for (const w of words) {
            const next = cur ? cur + " " + w : w;
            if (this.measure(next, f) <= maxW || !cur) { cur = next; } else { lines.push(cur); cur = w; }
        }
        if (cur) lines.push(cur);
        const out = lines.map(l => this.fit(l, maxW, f));
        if (out.length > maxLines) { const kept = out.slice(0, maxLines); kept[maxLines - 1] = this.fit(lines.slice(maxLines - 1).join(" "), maxW, f); return kept; }
        return out.length ? out : [""];
    }

    private effectiveStatus(r: TaskRow): string {
        const s = r.status.trim().toUpperCase();
        if (s === "COMPLETED" || r.taskCompleted) return "COMPLETED";
        if (s === "TESTING") return "TESTING";
        if ((s === "IN PROGRESS" || s === "OVERDUE") && daysBetween(r.end, new Date()) > 0) return "OVERDUE";
        return s;
    }
    /** Whole days past the deadline for any unfinished task (0 when on time, completed, terminated or parked). */
    private overdueDays(r: TaskRow, status: string): number {
        if (r.taskCompleted || status === "COMPLETED" || status === "TERMINATED" || status === "PARKING LOT") return 0;
        return Math.max(0, daysBetween(r.end, new Date()));
    }
    private statusColor(status: string): string {
        const c = this.settings.statusColors;
        const map: Record<StatusKey, string> = {
            "IN PROGRESS": colorOf(c.inProgress, "#299C96"), "TESTING": colorOf(c.testing, "#3978C6"), "OVERDUE": colorOf(c.overdue, "#D65B60"),
            "COMPLETED": colorOf(c.completed, "#426B5B"), "PARKING LOT": colorOf(c.parkingLot, "#D6A52A"), "TERMINATED": colorOf(c.terminated, "#8B5960")
        };
        return map[status as StatusKey] || colorOf(c.other, "#8A9690");
    }
    private barColor(r: TaskRow, status: string): string {
        if (r.fxColor) return r.fxColor;
        const c = this.settings.statusColors;
        if (c.applyOverrideToAll.value) return colorOf(c.barOverride, this.statusColor(status));
        return this.statusColor(status);
    }
    private fmt(d?: Date): string { return d ? d.toLocaleDateString(this.locale, { day: "2-digit", month: "short", year: "numeric" }) : "Not recorded"; }
    private monthLabel(d: Date, pattern: string): string {
        const short = d.toLocaleDateString(this.locale, { month: "short" });
        if (pattern === "MMM yyyy") return d.toLocaleDateString(this.locale, { month: "short", year: "numeric" });
        if (pattern === "MMM yy") return `${short} ${String(d.getFullYear()).slice(2)}`;
        if (pattern === "MM/yyyy") return `${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
        return d.toLocaleDateString(this.locale, { month: "long", year: "numeric" });
    }
    private weekLabel(d: Date, pattern: string): string {
        const short = d.toLocaleDateString(this.locale, { month: "short" });
        switch (pattern) {
            case "MMM d": return `${short} ${d.getDate()}`;
            case "dd/MM": return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
            case "MM/dd": return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
            case "week": return "W" + isoWeek(d);
            default: return `${d.getDate()} ${short}`;
        }
    }

    /* ---------------- DOM helpers ---------------- */

    private el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        if (parent) parent.appendChild(e);
        return e;
    }
    private svgEl(tag: string, attrs: Record<string, string | number>, parent?: Element, text?: string): SVGElement {
        const e = document.createElementNS(NS, tag);
        Object.keys(attrs).forEach(k => e.setAttribute(k, String(attrs[k])));
        if (text !== undefined) e.textContent = text;
        if (parent) parent.appendChild(e);
        return e;
    }
    private applyFont(e: HTMLElement, f: FontSpec, color?: string): void {
        e.style.fontFamily = f.family; e.style.fontSize = f.size + "px";
        e.style.fontWeight = f.bold ? "700" : "400"; e.style.fontStyle = f.italic ? "italic" : "normal";
        if (color) e.style.color = color;
    }
    private svgFont(f: FontSpec, color: string): Record<string, string | number> {
        return { "font-family": f.family, "font-size": f.size, "font-weight": f.bold ? 700 : 400, "font-style": f.italic ? "italic" : "normal", fill: color };
    }
    private clear(e: Element): void { while (e.firstChild) e.removeChild(e.firstChild); }

    private renderMessage(message: string, notes: string[] = []): void {
        this.clear(this.root);
        this.root.style.background = colorOf(this.settings.grid.background, "#F7F9F8");
        const box = this.el("div", "cia-empty", this.root);
        box.style.fontFamily = DEFAULT_FONT_CSS;
        box.style.fontSize = this.baseSize() + "px";
        box.style.color = TEXT_DARK;
        this.el("div", "cia-empty-title", box, message);
        notes.forEach(n => this.el("div", "cia-note", box, n));
    }

    /* ---------------- render ---------------- */

    private render(): void {
        const s = this.settings;
        if (!this.hasData || this.diagnostic) {
            this.renderMessage(this.diagnostic || "Add Task, Start Date and End Date to the field wells (a column or a DAX measure) to begin.", this.diagnostic ? this.notes : []);
            return;
        }
        const keepScroll = this.root.querySelector(".cia-body") as HTMLDivElement | null;
        if (keepScroll) this.bodyScroll = { left: keepScroll.scrollLeft, top: keepScroll.scrollTop };
        this.clear(this.root);
        const pad = Math.max(0, Number(s.layout.padding.value) || 0);
        const root = this.root;
        root.style.background = colorOf(s.grid.background, "#F7F9F8");
        root.style.padding = pad + "px";
        root.style.border = s.grid.showBorder.value ? "1px solid " + colorOf(s.grid.outerBorderColor, "#DCE5E0") : "none";
        root.style.fontFamily = DEFAULT_FONT_CSS;

        const range = this.currentRange();
        const win = rangeWindow(range);
        const inRange = this.rows.filter(r => overlaps(r, win));
        const visible = inRange.filter(r =>
            (this.fieldFilters.category === "All" || r.category === this.fieldFilters.category) &&
            (this.fieldFilters.teamManager === "All" || r.teamManager === this.fieldFilters.teamManager) &&
            (this.fieldFilters.requestor === "All" || r.requestor === this.fieldFilters.requestor) &&
            (this.fieldFilters.owner === "All" || r.owner === this.fieldFilters.owner) &&
            (this.fieldFilters.status === "All" || this.effectiveStatus(r) === this.fieldFilters.status) &&
            this.slicerFields.every(field => {
                const selected = this.filterSelections["dynamic:" + field.key];
                return !selected || selected.size === 0 || selected.has(r.slicerValues?.[field.key] || "—");
            }));

        if (s.dateFilter.show.value) this.renderFilterBar(range, win);
        const legendTop = s.legend.show.value && s.legend.position.value && s.legend.position.value.value === "top";
        if (legendTop) this.renderLegend();
        // Cards use the exact same locally filtered task set as the timeline.
        // Power BI report/page slicers are already reflected in this.rows by the host DataView.
        if (s.kpis.show.value) this.renderKpis(visible);
        const gridHost = this.el("div", "cia-grid", root);
        if (s.legend.show.value && !legendTop) this.renderLegend();
        if (this.notes.length) {
            const n = this.el("div", "cia-note", root, this.notes.join(" "));
            this.applyFont(n, { family: DEFAULT_FONT_CSS, size: Math.max(MIN_FONT, Number(s.textSizes.dataLabelFontSize.value) || MIN_FONT), bold: false, italic: false }, "#4A5852");
        }
        if (!visible.length) {
            const m = this.el("div", "cia-empty", gridHost, this.rows.length ? "No tasks overlap the selected date range / filters." : "No tasks.");
            this.applyFont(m, this.font(s.grid.rowFont, s.textSizes.rowFontSize), "#4A5852");
            return;
        }
        this.renderTimeline(gridHost, visible, win, range.mode !== "all" && !!s.dateFilter.zoomToRange.value);
    }

    private renderFilterBar(range: RangeState, win: { from?: Date; to?: Date }): void {
        const s = this.settings.dateFilter;
        const f = this.font(s.font, this.settings.textSizes.filterFontSize);
        const color = colorOf(s.fontColor, TEXT_DARK);
        const border = colorOf(s.controlBorder, "#7C9A8D");
        const bar = this.el("div", "cia-filterbar", this.root);
        bar.style.background = colorOf(s.background, "#FFFFFF");
        bar.style.borderColor = border;
        this.applyFont(bar, f, color);
        const ctlH = Math.max(30, f.size + 16);
        const style = (e: HTMLElement) => { this.applyFont(e, f, color); e.style.borderColor = border; e.style.height = ctlH + "px"; e.style.minHeight = ctlH + "px"; };

        const lbl = this.el("label", "cia-fb-label", bar, "Dates");
        lbl.style.fontWeight = "700"; this.applyFont(lbl, { ...f, bold: true }, color);
        const sel = this.el("select", "cia-fb-control", bar);
        sel.setAttribute("aria-label", "Date range");
        style(sel);
        [["all", "All dates"], ["past3", "Past 3 months"], ["past6", "Past 6 months"], ["custom", "Custom range"]].forEach(([v, t]) => {
            const o = this.el("option", undefined, sel, t); o.value = v;
        });
        sel.value = range.mode;
        sel.addEventListener("change", () => {
            const mode = sel.value as RangeMode;
            if (mode === "custom") {
                const w = rangeWindow(range);
                this.setRange({ mode, start: range.start || (w.from ? isoDate(w.from) : ""), end: range.end || (w.to ? isoDate(w.to) : "") });
            } else {
                this.setRange({ mode, start: range.start, end: range.end });
            }
        });
        const mkDate = (label: string, value: Date | undefined, which: "start" | "end") => {
            const sp = this.el("span", "cia-fb-sep", bar, label); this.applyFont(sp, { ...f, bold: true }, color);
            const inp = this.el("input", "cia-fb-control cia-fb-date", bar);
            inp.type = "date";
            inp.setAttribute("aria-label", label + " date");
            style(inp);
            inp.value = value ? isoDate(value) : "";
            inp.addEventListener("change", () => {
                const cur = this.currentRange();
                const w = rangeWindow(cur);
                const next: RangeState = { mode: "custom", start: cur.mode === "custom" ? cur.start : (w.from ? isoDate(w.from) : ""), end: cur.mode === "custom" ? cur.end : (w.to ? isoDate(w.to) : "") };
                next[which] = inp.value || "";
                this.setRange(next);
            });
        };
        mkDate("From", win.from, "start");
        mkDate("To", win.to, "end");

        if (s.showFieldFilters.value) {
            const defs: [string, string, (r: TaskRow) => string][] = [
                ["category", "Team", r => r.category], ["teamManager", "Team Manager", r => r.teamManager],
                ["requestor", "Requestor", r => r.requestor],
                ["owner", "Analyst", r => r.owner], ["status", "Status", r => this.effectiveStatus(r)]
            ];
            defs.forEach(([key, label, getter]) => {
                if (key === "teamManager" && !this.fieldHasValues("teamManager", r => r.teamManager)) return;
                if (key === "requestor" && !this.fieldHasValues("requestor", r => r.requestor)) return;
                const wrap = this.el("span", "cia-fb-field", bar);
                const fl = this.el("label", "cia-fb-label", wrap, label);
                this.applyFont(fl, { ...f, bold: true }, color);
                const fsel = this.el("select", "cia-fb-control", wrap);
                fsel.setAttribute("aria-label", label);
                style(fsel);
                const all = this.el("option", undefined, fsel, "All"); all.value = "All";
                Array.from(new Set(this.rows.map(getter).filter(v => !this.isBlank(v)))).sort().forEach(v => { const o = this.el("option", undefined, fsel, v); o.value = v; });
                fsel.value = this.fieldFilters[key] || "All";
                fsel.addEventListener("change", () => { this.fieldFilters[key] = fsel.value; this.render(); });
            });
            this.slicerFields.forEach(field => this.renderMultiSlicer(bar, field, f, color, border, ctlH));
        }
        const reset = this.el("button", "cia-fb-control cia-fb-button", bar, "Reset");
        style(reset);
        reset.addEventListener("click", () => {
            this.fieldFilters = { category: "All", teamManager: "All", requestor: "All", owner: "All", status: "All" };
            this.filterSelections = {};
            this.filterSearch = {};
            this.openFilterKey = null;
            this.setRange({ mode: "all", start: "", end: "" });
        });
        if (s.showAsOf.value) {
            const asOf = this.el("span", "cia-fb-asof", bar, "As of " + this.fmt(new Date()));
            asOf.style.marginLeft = "auto";
        }
    }

    private renderMultiSlicer(parent: HTMLElement, field: DynamicField, font: FontSpec, textColor: string, borderColor: string, height: number): void {
        const key = "dynamic:" + field.key;
        const wrap = this.el("span", "cia-fb-field cia-fb-multi", parent);
        wrap.style.position = "relative";
        const label = this.el("label", "cia-fb-label", wrap, field.displayName);
        this.applyFont(label, { ...font, bold: true }, textColor);
        const options = Array.from(new Set(this.rows.map(row => row.slicerValues?.[field.key] || "—"))).sort((a, b) => a.localeCompare(b));
        const selected = this.filterSelections[key] || new Set<string>();
        const trigger = this.el("button", "cia-fb-control cia-fb-multi-trigger", wrap, selected.size ? `${selected.size} selected ▾` : "All ▾");
        trigger.type = "button";
        trigger.setAttribute("aria-label", field.displayName + " filter");
        trigger.setAttribute("aria-expanded", String(this.openFilterKey === key));
        this.applyFont(trigger, font, textColor);
        trigger.style.borderColor = borderColor;
        trigger.style.height = height + "px";
        trigger.addEventListener("click", () => { this.openFilterKey = this.openFilterKey === key ? null : key; this.render(); });
        if (this.openFilterKey !== key) return;

        const menu = this.el("div", "cia-fb-menu", wrap);
        menu.setAttribute("role", "group");
        menu.setAttribute("aria-label", field.displayName + " values");
        const search = this.el("input", "cia-fb-control cia-fb-search", menu);
        search.type = "search";
        search.placeholder = "Search values";
        search.setAttribute("aria-label", "Search " + field.displayName);
        search.value = this.filterSearch[key] || "";
        this.applyFont(search, font, textColor);
        search.style.borderColor = borderColor;
        const actions = this.el("div", "cia-fb-menu-actions", menu);
        const action = (caption: string, callback: () => void) => {
            const button = this.el("button", "cia-fb-menu-action", actions, caption);
            button.type = "button";
            button.addEventListener("click", callback);
        };
        action("Select All", () => { this.filterSelections[key] = new Set(options); this.render(); });
        action("Clear Selection", () => { delete this.filterSelections[key]; this.render(); });
        const list = this.el("div", "cia-fb-options", menu);
        const optionElements: { item: HTMLElement; text: string }[] = [];
        options.forEach(value => {
            const item = this.el("label", "cia-fb-option", list);
            const checkbox = this.el("input", undefined, item);
            checkbox.type = "checkbox";
            checkbox.checked = selected.has(value);
            const caption = value === "—" ? "(Blank)" : value;
            this.el("span", undefined, item, caption);
            optionElements.push({ item, text: caption.toLocaleLowerCase() });
            checkbox.addEventListener("change", () => {
                const next = new Set(this.filterSelections[key] || []);
                if (checkbox.checked) next.add(value); else next.delete(value);
                if (next.size) this.filterSelections[key] = next; else delete this.filterSelections[key];
                this.filterSearch[key] = search.value;
                this.render();
            });
        });
        search.addEventListener("input", () => {
            this.filterSearch[key] = search.value;
            const query = search.value.trim().toLocaleLowerCase();
            optionElements.forEach(option => { option.item.style.display = option.text.includes(query) ? "flex" : "none"; });
        });
        const close = this.el("button", "cia-fb-menu-close", menu, "Close");
        close.type = "button";
        close.addEventListener("click", () => { this.openFilterKey = null; this.render(); });
    }

    private renderKpis(rows: TaskRow[]): void {
        const k = this.settings.kpis;
        const lf = this.font(k.labelFont, this.settings.textSizes.kpiLabelFontSize);
        const vs = Math.max(MIN_FONT, Number(this.settings.textSizes.kpiValueFontSize.value) || MIN_FONT);
        const box = this.el("div", "cia-kpis", this.root);
        const counts: Record<string, number> = { "IN PROGRESS": 0, "TESTING": 0, "OVERDUE": 0, "COMPLETED": 0 };
        rows.forEach(r => { const st = this.effectiveStatus(r); if (counts[st] !== undefined) counts[st]++; });
        const cards: [string, string, string, boolean][] = [
            ["In Progress", "IN PROGRESS", "\u25A4", k.showInProgress.value],
            ["Testing", "TESTING", "\u2697", k.showTesting.value],
            ["Overdue", "OVERDUE", "\u26A0", k.showOverdue.value],
            ["Completed", "COMPLETED", "\u2713", k.showCompleted.value]
        ];
        const renderCard = (label: string, value: string, col: string, glyph: string) => {
            const card = this.el("div", "cia-kpi", box);
            card.style.background = colorOf(k.background, "#FFFFFF");
            card.style.borderColor = colorOf(k.borderColor, "#B9CCC3");
            card.style.padding = Math.round(vs * 0.35) + "px " + Math.round(vs * 0.5) + "px";
            card.style.gap = Math.round(vs * 0.45) + "px";
            const icon = this.el("div", "cia-kpi-icon", card, glyph);
            icon.style.color = col; icon.style.background = col + "22";
            icon.style.fontSize = Math.max(MIN_FONT, Math.round(vs * 0.8)) + "px";
            icon.style.width = icon.style.height = Math.round(vs * 1.5) + "px";
            const body = this.el("div", undefined, card);
            const l = this.el("div", "cia-kpi-label", body, label);
            this.applyFont(l, lf, colorOf(k.labelColor, "#3B4742"));
            const v = this.el("div", "cia-kpi-value", body, value);
            v.style.fontSize = vs + "px"; v.style.color = col; v.style.fontFamily = lf.family;
        };
        cards.filter(c => c[3]).forEach(([label, key, glyph]) => renderCard(label, String(counts[key]), this.statusColor(key), glyph));

        const aggregation = (k.aggregation.value && k.aggregation.value.value) || "auto";
        const metricNames = new Map<string, { display: string; color: string }>();
        rows.forEach(r => r.kpiValues.forEach(m => {
            if (!metricNames.has(m.name)) metricNames.set(m.name, { display: m.name, color: "#286B54" });
        }));
        metricNames.forEach((meta, name) => {
            const values: number[] = [];
            rows.forEach(r => r.kpiValues.forEach(m => { if (m.name === name && Number.isFinite(m.value)) values.push(m.value); }));
            if (!values.length) return;
            let result: number;
            switch (aggregation) {
                case "first": result = values[0]; break;
                case "average": result = values.reduce((a, b) => a + b, 0) / values.length; break;
                case "minimum": result = Math.min(...values); break;
                case "maximum": result = Math.max(...values); break;
                case "auto": result = values.every(v => v === values[0]) ? values[0] : values.reduce((a, b) => a + b, 0); break;
                default: result = values.reduce((a, b) => a + b, 0); break;
            }
            const format = rows.flatMap(r => r.kpiValues).find(m => m.name === name)?.format || "";
            const percent = format.indexOf("%") >= 0;
            const currency = /[$€£¥]/.exec(format);
            const decimals = (format.match(/\.([0]+)/) || [])[1]?.length;
            const shown = (percent ? (result * 100).toLocaleString(this.locale, { maximumFractionDigits: decimals === undefined ? 1 : decimals }) + "%" : result.toLocaleString(this.locale, { maximumFractionDigits: decimals === undefined ? 2 : decimals }));
            renderCard(meta.display, (currency ? currency[0] : "") + shown, meta.color, "#");
        });
    }

    private renderLegend(): void {
        const s = this.settings;
        const f = this.font(s.legend.font, s.textSizes.legendFontSize);
        const legend = this.el("div", "cia-legend", this.root);
        this.applyFont(legend, f, colorOf(s.legend.color, "#3B4742"));
        const m = s.markers;
        const items: [string, string, boolean][] = [
            [this.statusColor("IN PROGRESS"), "In Progress", true], [this.statusColor("TESTING"), "Testing", true],
            [this.statusColor("OVERDUE"), "Overdue", true], [this.statusColor("COMPLETED"), "Completed", true]
        ];
        if (m.showDeadline.value) items.push([colorOf(m.deadlineColor, "#299C96"), "\u25C6 Business deadline", false]);
        if (m.showPlannedReview.value) items.push([colorOf(m.plannedReviewColor, "#D6A52A"), "\u25C6 Planned review", false]);
        if (m.showReviewDone.value) items.push([colorOf(m.reviewDoneColor, "#3978C6"), "\u25CF Review completed", false]);
        if (m.showTaskDone.value) items.push([colorOf(m.taskDoneColor, "#426B5B"), "\u25CF\u2713 Task completed", false]);
        if (m.showOverdue.value) items.push([colorOf(m.overdueColor, "#D65B60"), "\u2504 Overdue extension", false]);
        items.push(["", "Bar shading = elapsed schedule time", false]);
        items.forEach(([color, text, dot]) => {
            const span = this.el("span", undefined, legend);
            if (dot) { const d = this.el("i", "cia-dot", span); d.style.background = color; d.style.width = d.style.height = Math.round(f.size * 0.8) + "px"; }
            else if (color) span.style.color = color;
            span.appendChild(document.createTextNode(text));
        });
    }


    private isBlank(v: string | undefined): boolean {
        return !v || v === "\u2014" || !v.trim();
    }
    /** True when the well is bound and at least one row has a real value (not blank / em dash). */
    private fieldHasValues(role: string, getter: (r: TaskRow) => string): boolean {
        return this.bound.has(role) && this.rows.some(r => !this.isBlank(getter(r)));
    }

    /** Visible, ordered columns with their drawn widths (fixed mode scales them to the total). */
    private columns(): { cols: Column[]; scale: number } {
        const c = this.settings.columns;
        const fixed = COLUMN_KEYS.map((key, i) => ({ key, i, s: c.cols[key] }))
            .filter(x => {
                if (!x.s.show.value) return false;
                if (x.key === "requestor") return this.fieldHasValues("requestor", r => r.requestor);
                return true;
            })
            .map(x => {
                const order = Number(x.s.order.value) || x.i + 1;
                return {
                    key: x.key,
                    sortKey: order * 10 + (order !== x.i + 1 ? 0 : 5),
                    tie: x.i,
                    header: x.s.header.value || "",
                    width: Math.max(20, this.widthOverride[x.key] !== undefined ? this.widthOverride[x.key] : (Number(x.s.width.value) || 80)),
                    align: (x.s.align.value && x.s.align.value.value as string) || "left"
                };
            });
        const dynamic = this.additionalColumns.map((field, i) => {
            const config = this.dynamicColumnConfig[field.key] || {};
            const fallbackOrder = COLUMN_KEYS.length + i + 1;
            const order = Number(config.order) || fallbackOrder;
            const key = "additional:" + field.key;
            return {
                key,
                configKey: field.key,
                sortKey: order * 10,
                tie: COLUMN_KEYS.length + i,
                header: config.header || field.displayName,
                width: Math.max(40, this.widthOverride[key] !== undefined ? this.widthOverride[key] : (Number(config.width) || 140)),
                align: config.align || "left"
            };
        });
        const list = [...fixed, ...dynamic]
            .sort((a, b) => a.sortKey - b.sortKey || a.tie - b.tie)
            .map(x => ({
                key: x.key,
                configKey: "configKey" in x ? x.configKey : undefined,
                header: x.header,
                width: x.width,
                align: x.align
            }));
        if (this.columnOrder.length) {
            const order = new Map(this.columnOrder.map((key, index) => [key, index]));
            list.sort((a, b) => {
                const left = order.get(a.key), right = order.get(b.key);
                if (left === undefined && right === undefined) return 0;
                if (left === undefined) return 1;
                if (right === undefined) return -1;
                return left - right;
            });
        }
        let scale = 1;
        if (c.widthMode.value && c.widthMode.value.value === "fixed") {
            const total = Math.max(0, Number(c.gridWidth.value) || 0);
            const sum = list.reduce((n, x) => n + x.width, 0);
            if (total === 0) return { cols: [], scale: 0 };
            scale = sum > 0 ? total / sum : 1;
            list.forEach(x => { x.width = x.width * scale; });
        }
        return { cols: list, scale };
    }

    private cellText(key: string, r: TaskRow, status: string): string {
        if (key.startsWith("additional:")) return r.additionalValues?.[key.slice("additional:".length)] || "—";
        switch (key) {
            case "task": return r.task;
            case "owner": return r.owner;
            case "status": return status.charAt(0) + status.slice(1).toLowerCase();
            case "days": {
                if (r.taskCompleted || status === "COMPLETED") return "\u2014";
                return daysBetween(new Date(), r.end) + "d";
            }
            case "requestor": return r.requestor;
            case "priority": return r.priority || "\u2014";
            case "start": return this.fmt(r.start);
            case "end": return this.fmt(r.end);
        }
        return "";
    }

    private renderTimeline(host: HTMLDivElement, rows: TaskRow[], win: { from?: Date; to?: Date }, zoomToRange: boolean): void {
        const s = this.settings;
        const ts = s.textSizes;
        const headerFont = this.font(s.grid.headerFont, ts.headerFontSize);
        const rowFont = this.font(s.grid.rowFont, ts.rowFontSize);
        const groupFont = this.font(s.grid.groupFont, ts.groupFontSize);
        const axisFont = this.font(s.timeline.axisFont, ts.axisFontSize);
        const labelFont = this.font(s.dataLabels.font, ts.dataLabelFontSize);
        const markerFont = this.font(s.markers.labelFont, ts.markerLabelFontSize);
        const overdueFont = this.font(s.dataLabels.font, ts.overdueFontSize, true);
        const cellPad = Math.max(0, Number(s.columns.cellPadding.value) || 0);
        const wrapTasks = !!(s.columns.taskOverflow.value && s.columns.taskOverflow.value.value === "wrap");
        const showGroups = !!s.grid.showGroups.value;
        const { cols, scale } = this.columns();
        const gridW = Math.round(cols.reduce((n, c) => n + c.width, 0));

        // Time domain.
        const today = new Date();
        let min: number, max: number;
        if (zoomToRange && (win.from || win.to)) {
            const all: number[] = [];
            rows.forEach(r => { all.push(r.start.getTime(), r.end.getTime()); });
            min = win.from ? win.from.getTime() : Math.min(...all);
            max = win.to ? win.to.getTime() : Math.max(...all);
            const padMs = Math.max(DAY_MS, (max - min) * 0.01);
            min -= padMs; max += padMs;
        } else {
            const all: number[] = [today.getTime()];
            rows.forEach(r => [r.start, r.end, r.plannedReview, r.reviewCompleted, r.taskCompleted].forEach(d => { if (d) all.push(d.getTime()); }));
            const padDays = Math.max(0, Number(s.timeline.padDays.value) || 0);
            min = Math.min(...all) - padDays * DAY_MS; max = Math.max(...all) + padDays * DAY_MS;
            const a = new Date(min); a.setDate(1); a.setHours(0, 0, 0, 0);
            const b = new Date(max); b.setDate(1); b.setMonth(b.getMonth() + 1); b.setHours(0, 0, 0, 0);
            min = a.getTime(); max = b.getTime();
        }
        if (max - min < DAY_MS) max = min + DAY_MS;

        const pad = Math.max(0, Number(s.layout.padding.value) || 0);
        const avail = Math.max(100, this.viewport.width - 2 * pad - 14);
        const timelineW = Math.max(Number(s.layout.minTimelineWidth.value) || 500, avail - gridW);
        const totalW = gridW + timelineW;
        const x = (ms: number) => gridW + ((ms - min) / (max - min)) * timelineW;

        // Header geometry.
        const weekPattern = (s.timeline.weekFormat.value && s.timeline.weekFormat.value.value as string) || "d MMM";
        const monthPattern = (s.timeline.monthFormat.value && s.timeline.monthFormat.value.value as string) || "MMMM yyyy";
        const monthRowH = axisFont.size + 12;
        const weekRowH = weekPattern === "none" ? 0 : axisFont.size + 10;
        const headerH = Math.max(monthRowH + weekRowH, headerFont.size + 16);

        // Body rows.
        const barH = Math.max(4, Number(s.layout.barHeight.value) || 22);
        const rowPad = Math.max(0, Number(s.layout.rowPadding.value) || 0);
        // Row height adapts to the bar height, the text size (status pill = text + 8) and the row padding.
        const contentH = Math.max(barH, rowFont.size + 8);
        const baseRowH = Math.max(Number(s.layout.rowHeight.value) || 36, contentH + 2 * rowPad);
        const groupH = Math.max(Number(s.layout.groupRowHeight.value) || 28, groupFont.size + 12);
        const taskCol = cols.find(c => c.key === "task");
        const indent = showGroups ? 12 : 0;
        const lineH = Math.round(rowFont.size * 1.25);
        const makeTask = (r: TaskRow): BodyRow => {
            if (wrapTasks && taskCol) {
                const lines = this.wrap(r.task, taskCol.width - 2 * cellPad - indent, rowFont);
                return { kind: "task", row: r, lines, h: Math.max(baseRowH, lines.length * lineH + 2 * rowPad) };
            }
            return { kind: "task", row: r, h: baseRowH };
        };
        const body: BodyRow[] = [];
        const sorted = rows.slice().sort((a, b) => a.start.getTime() - b.start.getTime() || a.index - b.index);
        if (showGroups) {
            const groups = new Map<string, TaskRow[]>();
            sorted.forEach(r => { const g = groups.get(r.category); if (g) g.push(r); else groups.set(r.category, [r]); });
            Array.from(groups.keys()).sort((a, b) => a.localeCompare(b)).forEach(name => {
                const g = groups.get(name);
                body.push({ kind: "group", label: name, count: g.length, h: groupH });
                g.forEach(r => body.push(makeTask(r)));
            });
        } else {
            sorted.forEach(r => body.push(makeTask(r)));
        }
        const bodyH = body.reduce((n, b) => n + b.h, 0) + 4;

        // Containers: fixed header (scrolls horizontally with the body) + scrolling body.
        const headWrap = this.el("div", "cia-head", host);
        const scroller = this.el("div", "cia-body", host);
        const headSvg = this.svgEl("svg", { width: totalW, height: headerH, class: "cia-svg" }, headWrap);
        const svg = this.svgEl("svg", { width: totalW, height: bodyH, class: "cia-svg" }, scroller);
        scroller.addEventListener("scroll", () => { headWrap.scrollLeft = scroller.scrollLeft; this.bodyScroll = { left: scroller.scrollLeft, top: scroller.scrollTop }; });

        const rowBg = colorOf(s.grid.rowBackground, "#FFFFFF");
        const gridBg = colorOf(s.grid.gridBackground, "#FBFCFB");
        const divider = colorOf(s.grid.borderColor, "#DCE5E0");

        // ---- Header ----
        this.svgEl("rect", { x: 0, y: 0, width: gridW, height: headerH, fill: colorOf(s.grid.headerBackground, "#F3F6F4") }, headSvg);
        this.svgEl("rect", { x: gridW, y: 0, width: timelineW, height: headerH, fill: colorOf(s.timeline.axisBackground, "#F3F6F4") }, headSvg);
        const headColor = colorOf(s.grid.headerColor, TEXT_DARK);
        let cx = 0;
        cols.forEach(c => {
            const anchor = c.align === "center" ? "middle" : c.align === "right" ? "end" : "start";
            const tx = c.align === "center" ? cx + c.width / 2 : c.align === "right" ? cx + c.width - cellPad : cx + cellPad;
            const t = this.svgEl("text", Object.assign({ x: tx, y: headerH / 2 + headerFont.size * 0.35, "text-anchor": anchor }, this.svgFont(headerFont, headColor)), headSvg, this.fit(c.header, c.width - 2 * cellPad, headerFont));
            t.classList.add("cia-column-header");
            t.setAttribute("data-column-key", c.key);
            t.addEventListener("mousedown", (event: Event) => {
                const mouse = event as MouseEvent;
                if (mouse.button !== 0) return;
                this.columnDrag = { key: c.key, startX: mouse.clientX, startY: mouse.clientY, active: false };
            });
            this.svgEl("title", {}, t, c.header);
            cx += c.width;
            this.svgEl("line", { x1: cx, y1: 4, x2: cx, y2: headerH - 4, stroke: divider }, headSvg);
            if (s.columns.allowResize.value) {
                const key = c.key;
                const handle = this.svgEl("rect", { x: cx - 4, y: 0, width: 8, height: headerH, fill: "transparent", class: "cia-resize" }, headSvg);
                this.svgEl("title", {}, handle, "Drag to resize " + (c.header || key));
                handle.addEventListener("mousedown", (e: MouseEvent) => {
                    e.preventDefault(); e.stopPropagation();
                    const setW = this.widthOverride[key] !== undefined ? this.widthOverride[key] : c.width;
                    this.drag = { key, startX: e.clientX, startWidth: setW, scale: scale || 1 };
                });
            }
        });
        // Month and week labels.
        const axisColor = colorOf(s.timeline.axisColor, TEXT_DARK);
        const months: number[] = [];
        const m0 = new Date(min); m0.setDate(1); m0.setHours(0, 0, 0, 0);
        for (const m = new Date(m0.getTime()); m.getTime() < max; m.setMonth(m.getMonth() + 1)) months.push(m.getTime());
        const monthPx = timelineW / Math.max(1, (max - min) / (30.4 * DAY_MS));
        const sampleMonth = this.measure(this.monthLabel(new Date(2026, 8, 1), monthPattern), axisFont) + 10;
        const monthStep = Math.max(1, Math.ceil(sampleMonth / Math.max(1, monthPx)));
        const monthsG = this.svgEl("g", {}, headSvg);
        months.forEach((ms, i) => {
            const mx = x(ms);
            if (mx >= gridW - 1 && s.timeline.showMonthLines.value) this.svgEl("line", { x1: mx, y1: 0, x2: mx, y2: headerH, stroke: colorOf(s.timeline.monthLineColor, "#E6ECE8") }, monthsG);
            if (i % monthStep === 0) {
                const lx = Math.max(gridW + 4, mx + 5);
                const next = i + monthStep < months.length ? x(months[i + monthStep]) : gridW + timelineW;
                if (next - lx > 20) this.svgEl("text", Object.assign({ x: lx, y: monthRowH / 2 + axisFont.size * 0.35 }, this.svgFont(axisFont, axisColor)), monthsG, this.fit(this.monthLabel(new Date(ms), monthPattern), next - lx - 4, axisFont));
            }
        });
        const weeks: number[] = [];
        const w0 = startOfDay(new Date(min)); w0.setDate(w0.getDate() + ((8 - (w0.getDay() || 7)) % 7));
        for (const w = new Date(w0.getTime()); w.getTime() < max; w.setDate(w.getDate() + 7)) weeks.push(w.getTime());
        const weekPx = (7 * DAY_MS / (max - min)) * timelineW;
        const weekFont: FontSpec = { family: axisFont.family, size: axisFont.size, bold: false, italic: axisFont.italic };
        const weekStep = weekPattern === "none" ? 0 : Math.max(1, Math.ceil((this.measure(this.weekLabel(new Date(2026, 11, 28), weekPattern), weekFont) + 8) / Math.max(1, weekPx)));
        const todayX = x(today.getTime());
        const todayVisible = s.timeline.showToday.value && todayX >= gridW && todayX <= gridW + timelineW;
        const todayColor = colorOf(s.timeline.todayColor, "#547D70");
        const todayFont: FontSpec = { family: axisFont.family, size: axisFont.size, bold: true, italic: false };
        const todayW = this.measure("TODAY", todayFont) + 10;
        const todayPillX = Math.min(Math.max(todayX, gridW + todayW / 2), gridW + timelineW - todayW / 2);
        const showPill = todayVisible && !!s.timeline.showTodayLabel.value;
        if (weekStep) {
            weeks.forEach((ms, i) => {
                if (i % weekStep !== 0) return;
                const wx = x(ms);
                if (wx < gridW) return;
                const wl = this.weekLabel(new Date(ms), weekPattern);
                const lw = this.measure(wl, weekFont);
                if (showPill && Math.abs(wx + 3 + lw / 2 - todayPillX) < (lw + todayW) / 2 + 2) return;
                this.svgEl("text", Object.assign({ x: wx + 3, y: monthRowH + weekRowH / 2 + axisFont.size * 0.35 }, this.svgFont(weekFont, axisColor), {}), headSvg, wl);
            });
        }
        if (showPill) {
            this.svgEl("rect", { x: todayPillX - todayW / 2, y: headerH - todayFont.size - 8, width: todayW, height: todayFont.size + 6, rx: 4, fill: todayColor }, headSvg);
            this.svgEl("text", Object.assign({ x: todayPillX, y: headerH - 6, "text-anchor": "middle" }, this.svgFont(todayFont, "#FFFFFF")), headSvg, "TODAY");
        }
        this.svgEl("line", { x1: gridW, y1: 0, x2: gridW, y2: headerH, stroke: divider, "stroke-width": 1.5 }, headSvg);
        this.svgEl("line", { x1: 0, y1: headerH - 0.5, x2: totalW, y2: headerH - 0.5, stroke: divider }, headSvg);

        // ---- Body ----
        this.svgEl("rect", { x: 0, y: 0, width: totalW, height: bodyH, fill: rowBg }, svg);
        const defs = this.svgEl("defs", {}, svg);
        const clip = this.svgEl("clipPath", { id: "cia-tl-clip" }, defs);
        this.svgEl("rect", { x: gridW, y: 0, width: timelineW, height: bodyH }, clip);
        const bandColor = colorOf(s.grid.bandColor, "#F7FAF8");
        const rowLine = colorOf(s.grid.rowLineColor, "#EDF1EF");
        // Row backgrounds.
        let y = 0, taskIdx = 0;
        body.forEach(b => {
            if (b.kind === "group") {
                this.svgEl("rect", { x: 0, y, width: totalW, height: b.h, fill: colorOf(s.grid.groupBackground, "#E8F1ED") }, svg);
            } else {
                const fill = s.grid.banding.value && taskIdx % 2 === 1 ? bandColor : rowBg;
                this.svgEl("rect", { x: 0, y, width: totalW, height: b.h, fill }, svg);
                if (gridW > 0 && fill === rowBg && gridBg !== rowBg) this.svgEl("rect", { x: 0, y, width: gridW, height: b.h, fill: gridBg }, svg);
                taskIdx++;
            }
            y += b.h;
        });
        // Gridlines.
        const tl = this.svgEl("g", { "clip-path": "url(#cia-tl-clip)" }, svg);
        if (s.timeline.showWeekLines.value) weeks.forEach(ms => { const wx = x(ms); this.svgEl("line", { x1: wx, y1: 0, x2: wx, y2: bodyH, stroke: colorOf(s.timeline.weekLineColor, "#F0F3F1") }, tl); });
        if (s.timeline.showMonthLines.value) months.forEach(ms => { const mx = x(ms); this.svgEl("line", { x1: mx, y1: 0, x2: mx, y2: bodyH, stroke: colorOf(s.timeline.monthLineColor, "#E6ECE8") }, tl); });

        // Today line sits under the bars and labels so it never cuts through text.
        if (todayVisible) this.svgEl("line", { x1: todayX, y1: 0, x2: todayX, y2: bodyH, stroke: todayColor, "stroke-width": 2, "stroke-dasharray": "5 4" }, svg);

        const m = s.markers;
        const msize = Math.max(2, Number(m.markerSize.value) || 5);
        const radius = Math.max(0, Number(s.layout.barRadius.value) || 0);
        const tintOpacity = Math.max(0, Math.min(100, Number(s.statusColors.remainingOpacity.value))) / 100;
        const pillOpacity = Math.max(0, Math.min(100, Number(s.statusColors.pillOpacity.value))) / 100;
        const rowColor = colorOf(s.grid.rowColor, TEXT_DARK);
        const labelContent = (s.dataLabels.content.value && s.dataLabels.content.value.value as string) || "elapsed";
        const labelPos = (s.dataLabels.position.value && s.dataLabels.position.value.value as string) || "inside";
        const hasSelection = this.selectedKeys.size > 0;
        const diamond = (parent: Element, px: number, py: number, size: number, fill: string, label: string) => {
            const d = this.svgEl("polygon", { points: `${px},${py - size} ${px + size},${py} ${px},${py + size} ${px - size},${py}`, fill, stroke: "#FFFFFF", "stroke-width": 1 }, parent);
            this.svgEl("title", {}, d, label);
        };

        y = 0;
        body.forEach(b => {
            if (b.kind === "group") {
                const gt = this.svgEl("text", Object.assign({ x: cellPad + 2, y: y + b.h / 2 + groupFont.size * 0.35 }, this.svgFont(groupFont, colorOf(s.grid.groupColor, "#315B4D"))), svg,
                    this.fit(`\u25BE  ${b.label}  (${b.count})`, Math.max(gridW, 200) - cellPad, groupFont));
                this.svgEl("title", {}, gt, b.label);
                y += b.h;
                return;
            }
            const r = b.row;
            const status = this.effectiveStatus(r);
            const sColor = this.statusColor(status);
            const color = this.barColor(r, status);
            const cy = y + b.h / 2;
            const rowG = this.svgEl("g", { class: "cia-row" }, svg);
            if (hasSelection && r.selectionId && !this.selectedKeys.has(r.selectionId.getKey())) rowG.setAttribute("opacity", "0.35");
            if (s.grid.showRowLines.value) this.svgEl("line", { x1: 0, y1: y + b.h - 0.5, x2: totalW, y2: y + b.h - 0.5, stroke: rowLine }, rowG);

            // Grid cells.
            let colX = 0;
            cols.forEach(c => {
                const w = c.width;
                const inner = w - 2 * cellPad - (c.key === "task" ? indent : 0);
                const anchor = c.align === "center" ? "middle" : c.align === "right" ? "end" : "start";
                const tx = c.align === "center" ? colX + w / 2 : c.align === "right" ? colX + w - cellPad : colX + cellPad + (c.key === "task" ? indent : 0);
                const raw = this.cellText(c.key, r, status);
                if (c.key === "status") {
                    const fsb: FontSpec = { family: rowFont.family, size: rowFont.size, bold: true, italic: rowFont.italic };
                    const label = this.fit(raw, inner - 12, fsb);
                    const pw = Math.min(inner, this.measure(label, fsb) + 14);
                    const px = c.align === "center" ? colX + (w - pw) / 2 : c.align === "right" ? colX + w - cellPad - pw : colX + cellPad;
                    if (pw > 0) this.svgEl("rect", { x: px, y: cy - (fsb.size + 8) / 2, width: pw, height: fsb.size + 8, rx: 5, fill: sColor, opacity: pillOpacity }, rowG);
                    const t = this.svgEl("text", Object.assign({ x: px + pw / 2, y: cy + fsb.size * 0.35, "text-anchor": "middle" }, this.svgFont(fsb, sColor)), rowG, label);
                    this.svgEl("title", {}, t, raw);
                } else if (c.key === "task" && b.lines) {
                    const t = this.svgEl("text", Object.assign({ x: tx, y: 0, "text-anchor": anchor }, this.svgFont(rowFont, rowColor)), rowG);
                    const top = cy - (b.lines.length * lineH) / 2 + lineH / 2 + rowFont.size * 0.35;
                    b.lines.forEach((ln, i) => this.svgEl("tspan", { x: tx, y: top + i * lineH }, t, ln));
                    this.svgEl("title", {}, t, raw);
                } else {
                    const isDays = c.key === "days";
                    const neg = isDays && /^-/.test(raw);
                    const t = this.svgEl("text", Object.assign({ x: tx, y: cy + rowFont.size * 0.35, "text-anchor": anchor }, this.svgFont(rowFont, neg ? this.statusColor("OVERDUE") : rowColor)), rowG, this.fit(raw, inner, rowFont));
                    this.svgEl("title", {}, t, raw);
                }
                colX += w;
            });

            // Timeline.
            const g = this.svgEl("g", { "clip-path": "url(#cia-tl-clip)" }, rowG);
            const tlLeft = gridW + 3, tlRight = gridW + timelineW - 3;
            const sx = x(r.start.getTime()), ex = x(r.end.getTime()), bw = Math.max(4, ex - sx);
            this.svgEl("rect", { x: sx, y: cy - barH / 2, width: bw, height: barH, rx: radius, fill: color, opacity: tintOpacity }, g);
            const elapsed = Math.max(0, Math.min(1, (Date.now() - r.start.getTime()) / Math.max(1, r.end.getTime() - r.start.getTime())));
            const solidW = Math.max(0, bw * elapsed);
            if (elapsed > 0) this.svgEl("rect", { x: sx, y: cy - barH / 2, width: solidW, height: barH, rx: radius, fill: color }, g);

            // Collision bookkeeping: every label / symbol reserves an x-interval on this row.
            const occ: [number, number][] = [];
            const take = (a: number, b: number) => { occ.push([a, b]); };
            const isFree = (a: number, b: number) => a >= tlLeft && b <= tlRight && !occ.some(o => a < o[1] + 3 && b > o[0] - 3);
            const nextFree = (a: number, w: number): number | null => {
                let x0 = a;
                for (let i = 0; i < 8; i++) {
                    const hit = occ.filter(o => x0 < o[1] + 3 && x0 + w > o[0] - 3);
                    if (!hit.length) return x0 + w <= tlRight ? x0 : null;
                    x0 = Math.max(...hit.map(o => o[1])) + 4;
                }
                return null;
            };
            const pill = (x0: number, w: number, text: string, f: FontSpec, fill: string, stroke: string, fg: string, tip?: string) => {
                const h = f.size + 6;
                this.svgEl("rect", { x: x0, y: cy - h / 2, width: w, height: h, rx: Math.min(h / 2, 8), fill, stroke, "stroke-width": 1 }, g);
                const t = this.svgEl("text", Object.assign({ x: x0 + w / 2, y: cy + f.size * 0.35, "text-anchor": "middle" }, this.svgFont(f, fg)), g, text);
                if (tip) this.svgEl("title", {}, t, tip);
            };

            // Milestone symbols.
            const dlColor = colorOf(m.deadlineColor, "#299C96");
            if (m.showDeadline.value) { diamond(g, ex, cy, msize, dlColor, "Deadline " + this.fmt(r.end)); take(ex - msize - 1, ex + msize + 1); }
            const pr = r.plannedReview && m.showPlannedReview.value ? { px: x(r.plannedReview.getTime()), c: colorOf(m.plannedReviewColor, "#D6A52A"), text: `IR ${this.fmt(r.plannedReview)}` } : null;
            const rv = r.reviewCompleted && m.showReviewDone.value ? { px: x(r.reviewCompleted.getTime()), c: colorOf(m.reviewDoneColor, "#3978C6"), text: `Reviewed ${this.fmt(r.reviewCompleted)}` } : null;
            const td = r.taskCompleted && m.showTaskDone.value ? { px: x(r.taskCompleted.getTime()), c: colorOf(m.taskDoneColor, "#426B5B"), text: `Done ${this.fmt(r.taskCompleted)}` } : null;
            if (pr) { diamond(g, pr.px, cy, msize, pr.c, `${r.reviewId} | Planned review ${this.fmt(r.plannedReview)}`); take(pr.px - msize - 1, pr.px + msize + 1); }
            if (rv) {
                const c = this.svgEl("circle", { cx: rv.px, cy, r: msize, fill: rv.c, stroke: "#FFFFFF", "stroke-width": 1.5 }, g);
                this.svgEl("title", {}, c, `Review completed ${this.fmt(r.reviewCompleted)}`);
                take(rv.px - msize - 1, rv.px + msize + 1);
            }
            if (td) {
                const c = this.svgEl("circle", { cx: td.px, cy, r: msize + 2, fill: td.c, stroke: "#FFFFFF", "stroke-width": 1.5 }, g);
                this.svgEl("title", {}, c, `Task completed ${this.fmt(r.taskCompleted)}`);
                const cf = Math.max(MIN_FONT, Math.round((msize + 2) * 1.5));
                this.svgEl("text", { x: td.px, y: cy + cf * 0.35, fill: "#FFFFFF", "font-size": cf, "font-weight": 700, "text-anchor": "middle", "font-family": DEFAULT_FONT_CSS }, g, "\u2713");
                take(td.px - msize - 3, td.px + msize + 3);
            }

            // Data label text (always also in the tooltip).
            const days = daysBetween(today, r.end);
            const textByContent: Record<string, string> = {
                elapsed: `${Math.round(elapsed * 100)}%`,
                daysLeft: r.taskCompleted ? "Done" : `${days}d`,
                duration: `${Math.max(1, Math.round((r.end.getTime() - r.start.getTime()) / DAY_MS))}d`,
                dates: `${this.fmt(r.start)} \u2013 ${this.fmt(r.end)}`,
                end: this.fmt(r.end),
                task: r.task,
                status: status.charAt(0) + status.slice(1).toLowerCase()
            };
            const lt = textByContent[labelContent] || textByContent.elapsed;
            const lw = this.measure(lt, labelFont);
            let labelPlaced = false;
            if (s.dataLabels.show.value && labelPos === "inside") {
                // Candidate regions inside the bar: the solid (elapsed) part and the light remaining part.
                const tintBg = mixHex(color, "#FFFFFF", 1 - tintOpacity);
                const rEnd = sx + bw;
                const regions = [
                    { a: sx, b: sx + solidW, bg: color },
                    { a: sx + solidW, b: rEnd, bg: tintBg }
                ];
                if (!(labelContent === "elapsed" && solidW > 0) && regions[1].b - regions[1].a > regions[0].b - regions[0].a) regions.reverse();
                for (const reg of regions) {
                    if (labelPlaced || reg.b - reg.a < lw + 10) continue;
                    const cxm = (reg.a + reg.b) / 2;
                    if (!isFree(cxm - lw / 2, cxm + lw / 2)) continue;
                    const fg = s.dataLabels.autoContrast.value ? textOn(reg.bg) : colorOf(s.dataLabels.color, "#FFFFFF");
                    this.svgEl("text", Object.assign({ x: cxm, y: cy + labelFont.size * 0.35, "text-anchor": "middle" }, this.svgFont(labelFont, fg)), g, lt);
                    take(cxm - lw / 2, cxm + lw / 2);
                    labelPlaced = true;
                }
            }

            // Overdue extension + "N days overdue" pill.
            const od = this.overdueDays(r, status);
            if (od > 0 && m.showOverdue.value) {
                const oc = colorOf(m.overdueColor, "#D65B60");
                const lineA = ex + (m.showDeadline.value ? msize + 2 : 3);
                const segA = Math.max(lineA, tlLeft), segB = Math.min(todayX, tlRight);
                if (segB > segA) {
                    this.svgEl("line", { x1: segA, y1: cy, x2: segB, y2: cy, stroke: oc, "stroke-width": 2, "stroke-dasharray": "5 4" }, g);
                    take(Math.max(ex, tlLeft), segB);
                }
                if (m.showOverdueLabel.value) {
                    const variants = [`${od} ${od === 1 ? "day" : "days"} overdue`, `${od}d overdue`, `${od}d`];
                    const pw = (t: string) => Math.ceil(this.measure(t, overdueFont)) + 14;
                    const fg = mixHex(oc, "#000000", 0.5), bg = mixHex(oc, "#FFFFFF", 0.88);
                    const tip = `${od} ${od === 1 ? "day" : "days"} overdue (deadline ${this.fmt(r.end)})`;
                    const room = segB - segA - 8;
                    const fit = variants.find(t => pw(t) <= room);
                    if (fit) {
                        // Sits on the dotted line, centred on the overdue extension.
                        const w = pw(fit), x0 = (segA + segB) / 2 - w / 2;
                        pill(x0, w, fit, overdueFont, bg, oc, fg, tip);
                        take(x0, x0 + w);
                    } else {
                        // Extension too short: put the pill just right of the today line, else left of the bar, else clamp inside the chart.
                        let placed = false;
                        for (const t of variants) {
                            const w = pw(t);
                            const rx = nextFree(Math.max(segB, ex) + 8, w);
                            if (rx !== null) { pill(rx, w, t, overdueFont, bg, oc, fg, tip); take(rx, rx + w); placed = true; break; }
                            const lx = sx - 6 - w;
                            if (isFree(lx, lx + w)) { pill(lx, w, t, overdueFont, bg, oc, fg, tip); take(lx, lx + w); placed = true; break; }
                        }
                        if (!placed) {
                            const t = variants[2], w = pw(t), x0 = Math.max(tlLeft, tlRight - w);
                            pill(x0, w, t, overdueFont, bg, oc, fg, tip); take(x0, x0 + w);
                        }
                    }
                }
            }

            // Outside data label: right of the bar end; jumps past anything in the way; falls back to the left of the bar; else tooltip only.
            if (s.dataLabels.show.value && !labelPlaced) {
                const outColor = colorOf(s.dataLabels.outsideColor, TEXT_DARK);
                const start = ex + (m.showDeadline.value ? msize + 5 : 5);
                let x0 = nextFree(start, lw);
                if (x0 === null) { const lx = sx - 5 - lw; if (isFree(lx, lx + lw)) x0 = lx; }
                if (x0 !== null) {
                    this.svgEl("text", Object.assign({ x: x0, y: cy + labelFont.size * 0.35 }, this.svgFont(labelFont, outColor)), g, lt);
                    take(x0, x0 + lw);
                    labelPlaced = true;
                }
            }

            // Milestone labels: small white pills, only where there is room (the full text is always in the tooltip).
            if (m.showLabels.value) {
                [td, rv, pr].forEach(mk => {
                    if (!mk) return;
                    const w = Math.ceil(this.measure(mk.text, markerFont)) + 10;
                    const rx = mk.px + msize + 5;
                    const lx = mk.px - msize - 5 - w;
                    const x0 = isFree(rx, rx + w) ? rx : (isFree(lx, lx + w) ? lx : null);
                    if (x0 === null) return;
                    pill(x0, w, mk.text, markerFont, "#FFFFFF", mk.c, TEXT_DARK);
                    take(x0, x0 + w);
                });
            }
            // Hit area + tooltip + selection.
            const hit = this.svgEl("rect", { x: 0, y, width: totalW, height: b.h, fill: "transparent", class: "cia-hit" }, rowG);
            const tt = this.settings.tooltips;
            const tooltipLines: string[] = [];
            const addTooltip = (label: string, value: string | undefined) => {
                const clean = (value || "").trim();
                if (!clean || clean === "—" || clean === "Not recorded" || clean === "Untitled task") return;
                tooltipLines.push(label ? label + ": " + clean : clean);
            };
            if (tt.showTask.value) addTooltip("", r.task);
            if (tt.showOwner.value && this.bound.has("owner")) addTooltip("Owner", r.owner);
            if (tt.showRequestor.value && this.bound.has("requestor")) addTooltip("Requestor", r.requestor);
            if (tt.showStatus.value && this.bound.has("status")) addTooltip("Status", status);
            if (tt.showStart.value) addTooltip("Start", r.start ? this.fmt(r.start) : undefined);
            if (tt.showDeadline.value) addTooltip(tt.deadlineLabel.value || "Deadline", r.end ? this.fmt(r.end) : undefined);
            if (tt.showPlannedReview.value) addTooltip(tt.plannedReviewLabel.value || "IR date", r.plannedReview ? this.fmt(r.plannedReview) : undefined);
            if (tt.showReviewCompleted.value) addTooltip("Review completed", r.reviewCompleted ? this.fmt(r.reviewCompleted) : undefined);
            if (tt.showTaskCompleted.value) addTooltip("Task completed", r.taskCompleted ? this.fmt(r.taskCompleted) : undefined);
            if (tt.showPriority.value && this.bound.has("priority")) addTooltip("Priority", r.priority);
            if (tt.showOverdue.value && od > 0) addTooltip("Overdue", od + (od === 1 ? " day" : " days"));
            if (tt.showExtraFields.value) r.tooltipValues.forEach(f => addTooltip(f.name, f.value));
            if (s.dataLabels.show.value) addTooltip("Data label", lt + (labelPlaced ? "" : " (not shown, no room)"));
            const tooltipItems: powerbi.extensibility.VisualTooltipDataItem[] = tooltipLines.map((line, i) => {
                const split = line.indexOf(": ");
                return split > 0 ? { displayName: line.slice(0, split), value: line.slice(split + 2) } : { displayName: i === 0 ? "Task" : "", value: line };
            });
            const tooltipService = this.host.tooltipService;
            if (tooltipService && tooltipService.enabled() && tooltipItems.length) {
                const showTooltip = (ev: MouseEvent) => tooltipService.show({ coordinates: [ev.clientX, ev.clientY], isTouchEvent: false, dataItems: tooltipItems, identities: r.selectionId ? [r.selectionId] : [] });
                hit.addEventListener("mouseenter", showTooltip);
                hit.addEventListener("mousemove", ev => tooltipService.move({ coordinates: [ev.clientX, ev.clientY], isTouchEvent: false, identities: r.selectionId ? [r.selectionId] : [] }));
            } else if (tooltipLines.length) {
                this.svgEl("title", {}, hit, tooltipLines.join("\n"));
            }
            if (tooltipService) hit.addEventListener("mouseleave", () => tooltipService.hide({ isTouchEvent: false, immediately: true }));
            hit.addEventListener("click", (ev: MouseEvent) => {
                if (!r.selectionId) return;
                this.selectionManager.select(r.selectionId, ev.ctrlKey || ev.metaKey).then((ids: ISelectionId[]) => {
                    this.selectedKeys = new Set(ids.map(id => id.getKey()));
                    this.render();
                });
            });
            hit.addEventListener("contextmenu", (ev: MouseEvent) => {
                this.selectionManager.showContextMenu(r.selectionId || {}, { x: ev.clientX, y: ev.clientY });
                ev.preventDefault(); ev.stopPropagation();
            });
            y += b.h;
        });
        // Divider on top.
        if (gridW > 0) this.svgEl("line", { x1: gridW, y1: 0, x2: gridW, y2: bodyH, stroke: divider, "stroke-width": 1.5 }, svg);

        scroller.scrollLeft = this.bodyScroll.left;
        scroller.scrollTop = this.bodyScroll.top;
        headWrap.scrollLeft = scroller.scrollLeft;
    }

    /* ---------------- column resize ---------------- */

    private onDragMove(e: MouseEvent): void {
        if (!this.drag) return;
        const d = this.drag;
        const next = Math.max(20, Math.min(800, Math.round(d.startWidth + (e.clientX - d.startX) / (d.scale || 1))));
        if (this.widthOverride[d.key] === next) return;
        this.widthOverride[d.key] = next;
        if (!this.dragFrame) this.dragFrame = requestAnimationFrame(() => { this.dragFrame = 0; this.render(); });
    }
    private onDragEnd(): void {
        if (!this.drag) return;
        const key = this.drag.key;
        this.drag = null;
        const w = this.widthOverride[key];
        if (w === undefined) return;
        const props: { [name: string]: powerbi.DataViewPropertyValue } = {};
        if (key.startsWith("additional:")) {
            const configKey = key.slice("additional:".length);
            this.dynamicColumnConfig[configKey] = { ...(this.dynamicColumnConfig[configKey] || {}), width: w };
            props.additionalColumnConfig = JSON.stringify(this.dynamicColumnConfig);
            this.settings.columns.additionalColumnConfig.value = JSON.stringify(this.dynamicColumnConfig);
        } else {
            props[key + "Width"] = w;
            this.settings.columns.cols[key as ColumnKey].width.value = w;
        }
        this.host.persistProperties({ merge: [{ objectName: "columns", selector: null, properties: props }] });
        // Keep the override until the persisted value arrives, so the column doesn't jump back.
        delete this.widthOverride[key];
    }

    private onColumnDragMove(event: MouseEvent): void {
        const drag = this.columnDrag;
        if (!drag) return;
        if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 6) drag.active = true;
        if (!drag.active) return;
        this.root.querySelectorAll(".cia-column-drag-target").forEach(element => element.classList.remove("cia-column-drag-target"));
        const element = document.elementFromPoint(event.clientX, event.clientY);
        const target = element && element.closest("text.cia-column-header[data-column-key]");
        drag.targetKey = target && this.root.contains(target) ? target.getAttribute("data-column-key") || undefined : undefined;
        if (target && this.root.contains(target)) target.classList.add("cia-column-drag-target");
    }

    private onColumnDragEnd(event: MouseEvent): void {
        const drag = this.columnDrag;
        if (!drag) return;
        this.columnDrag = null;
        this.root.querySelectorAll(".cia-column-drag-target").forEach(element => element.classList.remove("cia-column-drag-target"));
        if (!drag.active || !drag.targetKey || drag.key === drag.targetKey) return;
        const columns = this.columns().cols.slice();
        const from = columns.findIndex(column => column.key === drag.key);
        const to = columns.findIndex(column => column.key === drag.targetKey);
        if (from < 0 || to < 0) return;
        const target = this.root.querySelector(`text.cia-column-header[data-column-key="${CSS.escape(drag.targetKey)}"]`);
        const insertAfter = !!target && event.clientX >= target.getBoundingClientRect().left + target.getBoundingClientRect().width / 2;
        const [moved] = columns.splice(from, 1);
        let index = columns.findIndex(column => column.key === drag.targetKey);
        if (insertAfter) index++;
        columns.splice(Math.max(0, Math.min(columns.length, index)), 0, moved);
        this.columnOrder = columns.map(column => column.key);
        this.persistDynamicColumnConfig();
        this.render();
    }
}
