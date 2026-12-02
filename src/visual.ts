"use strict";

import powerbi from "powerbi-visuals-api";
import "../style/visual.less";
import IVisual = powerbi.extensibility.visual.IVisual;
import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import DataView = powerbi.DataView;
import DataViewTable = powerbi.DataViewTable;
import ISelectionId = powerbi.visuals.ISelectionId;

interface TaskRow {
    task: string; start: Date; end: Date; status: string; category: string;
    owner: string; requestor: string; plannedReview?: Date; reviewCompleted?: Date;
    taskCompleted?: Date; reviewId: string; priority: string; selectionId?: ISelectionId;
}

const COLORS: Record<string, string> = {
    "IN PROGRESS": "#299C96", "TESTING": "#3978C6", "OVERDUE": "#D65B60",
    "COMPLETED": "#426B5B", "PARKING LOT": "#D6A52A", "TERMINATED": "#8B5960"
};
const NS = "http://www.w3.org/2000/svg";

/**
 * Convert whatever Power BI hands us for a date role into a Date.
 * Columns usually arrive as Date objects, but DAX measures (and text/number columns) can arrive
 * as ISO text, yyyymmdd, epoch milliseconds/seconds or Excel serial numbers.
 */
export function coerceDate(v: unknown): Date | undefined {
    if (v === null || v === undefined || v === "") return undefined;
    if (v instanceof Date) return isNaN(v.getTime()) ? undefined : v;
    let n: number | undefined;
    if (typeof v === "number") n = v;
    else if (typeof v === "string") {
        const t = v.trim();
        if (!t) return undefined;
        if (/^-?\d+(\.\d+)?$/.test(t)) n = Number(t);
        else { const d = new Date(t); return isNaN(d.getTime()) ? undefined : d; }
    } else if (typeof v === "boolean") return undefined;
    else { const d = new Date(v as any); return isNaN(d.getTime()) ? undefined : d; }
    if (n === undefined || !isFinite(n)) return undefined;
    if (n >= 19000101 && n <= 29991231 && Number.isInteger(n)) {           // yyyymmdd
        const d = new Date(Math.floor(n / 10000), Math.floor((n % 10000) / 100) - 1, n % 100);
        return isNaN(d.getTime()) ? undefined : d;
    }
    if (n >= 1e11) return new Date(n);                                      // epoch milliseconds
    if (n >= 1e9) return new Date(n * 1000);                                // epoch seconds
    if (n >= 20000 && n <= 80000) return new Date(Math.round((n - 25569) * 86400000) + new Date().getTimezoneOffset() * 60000); // Excel / DAX serial
    return undefined;
}

export class Visual implements IVisual {
    private host: IVisualHost;
    private selectionManager: ISelectionManager;
    private root: HTMLDivElement;
    private kpis: HTMLDivElement;
    private controls: HTMLDivElement;
    private scroll: HTMLDivElement;
    private legend: HTMLDivElement;
    private rows: TaskRow[] = [];
    private filteredRows: TaskRow[] = [];
    private filters: Record<string, string> = { category: "All", owner: "All", status: "All" };
    private showKpis = true;
    private showLabels = true;
    private showPercentages = true;
    private rowHeight = 34;
    private barThickness = 13;
    private selectedKeys = new Set<string>();

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.selectionManager = this.host.createSelectionManager();
        this.root = document.createElement("div");
        this.root.className = "cia-gantt";
        const header = document.createElement("div");
        header.className = "cia-header";
        const titleWrap = document.createElement("div");
        const title = document.createElement("div"); title.className = "cia-title"; title.textContent = "CIA Sales Request | Delivery Overview";
        const subtitle = document.createElement("div"); subtitle.className = "cia-subtitle"; subtitle.textContent = "Schedules, SLA deadlines and task status";
        titleWrap.append(title, subtitle);
        const dateEl = document.createElement("div"); dateEl.className = "cia-date";
        header.append(titleWrap, dateEl);
        this.kpis = document.createElement("div"); this.kpis.className = "cia-kpis";
        this.controls = document.createElement("div"); this.controls.className = "cia-controls";
        this.scroll = document.createElement("div"); this.scroll.className = "cia-scroll";
        this.legend = document.createElement("div"); this.legend.className = "cia-legend";
        this.root.append(header, this.kpis, this.controls, this.scroll, this.legend);
        options.element.appendChild(this.root);
    }

    public update(options: VisualUpdateOptions): void {
        const dv: DataView | undefined = options.dataViews && options.dataViews[0];
        if (!dv || !dv.table || !dv.table.rows || !dv.table.columns) {
            this.showEmpty("Add Task, Start Date and End Date (columns or measures) to the field wells to begin.");
            return;
        }
        const bound = new Set<string>();
        dv.table.columns.forEach(c => { if (c.roles) Object.keys(c.roles).forEach(r => { if (c.roles![r]) bound.add(r); }); });
        const missing = [["task", "Task"], ["startDate", "Start Date"], ["endDate", "End Date"]].filter(([k]) => !bound.has(k)).map(([, n]) => n);
        if (missing.length) { this.showEmpty("Add " + missing.join(", ") + " to the field wells to begin."); return; }
        this.readSettings(dv);
        this.rows = this.parseRows(dv.table);
        if (!this.rows.length) { this.showEmpty("No valid tasks found. Check that Task, Start Date and End Date are populated."); return; }
        const dateLabel = this.root.querySelector(".cia-date");
        if (dateLabel) dateLabel.textContent = "As of " + new Date().toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
        this.renderKpis();
        this.renderControls();
        this.applyFilters();
        this.renderLegend();
    }

    private readSettings(dv: DataView): void {
        const g: any = dv.metadata && dv.metadata.objects && (dv.metadata.objects as any).general;
        if (!g) return;
        this.showKpis = g.showKpis !== false;
        this.showLabels = g.showMilestoneLabels !== false;
        this.showPercentages = g.showPercentages !== false;
        this.rowHeight = Math.max(26, Math.min(52, Number(g.rowHeight) || 34));
        this.barThickness = Math.max(7, Math.min(22, Number(g.barThickness) || 13));
    }

    private parseRows(table: DataViewTable): TaskRow[] {
        const indexes: Record<string, number> = {};
        table.columns.forEach((c, i) => { if (c.roles) Object.keys(c.roles).forEach(r => { if (c.roles![r] && indexes[r] === undefined) indexes[r] = i; }); });
        const val = (r: any[], role: string): any => indexes[role] === undefined ? null : r[indexes[role]];
        const date = (v: any): Date | undefined => coerceDate(v);
        const text = (v: any, fallback = ""): string => v === null || v === undefined || v === "" ? fallback : String(v);
        return table.rows.map((r, i) => {
            const start = date(val(r, "startDate")); const end = date(val(r, "endDate"));
            if (!start || !end) return null;
            const row: TaskRow = {
                task: text(val(r, "task"), "Untitled task"), start, end,
                status: text(val(r, "status"), "In Progress"), category: text(val(r, "category"), "Ungrouped"),
                owner: text(val(r, "owner"), "—"), requestor: text(val(r, "requestor"), "—"),
                plannedReview: date(val(r, "plannedReview")), reviewCompleted: date(val(r, "reviewCompleted")),
                taskCompleted: date(val(r, "taskCompleted")), reviewId: text(val(r, "reviewId"), "Internal review"),
                priority: text(val(r, "priority"), "")
            };
            try { row.selectionId = this.host.createSelectionIdBuilder().withTable(table, i).createSelectionId(); } catch (_) { /* selection is optional */ }
            return row;
        }).filter((x): x is TaskRow => x !== null);
    }

    private effectiveStatus(r: TaskRow): string {
        const s = r.status.trim().toUpperCase();
        if (s === "COMPLETED" || r.taskCompleted) return "COMPLETED";
        if (s === "TESTING") return "TESTING";
        if (s === "IN PROGRESS" && new Date() > r.end) return "OVERDUE";
        return s;
    }

    private renderKpis(): void {
        this.kpis.style.display = this.showKpis ? "grid" : "none";
        if (!this.showKpis) return;
        const counts: Record<string, number> = { "IN PROGRESS": 0, "TESTING": 0, "OVERDUE": 0, "COMPLETED": 0 };
        this.rows.forEach(r => { const s = this.effectiveStatus(r); if (counts[s] !== undefined) counts[s]++; });
        const cards = [
            ["In Progress", counts["IN PROGRESS"], "▤", "#299C96", "#E1F1ED"],
            ["Testing", counts["TESTING"], "⚗", "#3978C6", "#E5EDF9"],
            ["Overdue", counts["OVERDUE"], "⚠", "#C94D54", "#F9E7E7"],
            ["Completed", counts["COMPLETED"], "✓", "#426B5B", "#E2EEE8"]
        ];
        this.clear(this.kpis);
        cards.forEach(c => {
            const card = document.createElement("div"); card.className = "cia-kpi";
            const icon = document.createElement("div"); icon.className = "cia-kpi-icon"; icon.style.color = String(c[3]); icon.style.background = String(c[4]); icon.textContent = String(c[2]);
            const body = document.createElement("div");
            const label = document.createElement("div"); label.className = "cia-kpi-label"; label.textContent = String(c[0]);
            const value = document.createElement("div"); value.className = "cia-kpi-value"; value.style.color = String(c[3]); value.textContent = String(c[1]);
            body.append(label, value); card.append(icon, body); this.kpis.appendChild(card);
        });
    }

    private renderControls(): void {
        const defs: [string, string, (r: TaskRow) => string][] = [
            ["category", "Team", r => r.category], ["owner", "Analyst", r => r.owner], ["status", "Status", r => this.effectiveStatus(r)]
        ];
        this.clear(this.controls);
        defs.forEach(([key, label, getter]) => {
            const select = document.createElement("select"); select.setAttribute("aria-label", label);
            const values = Array.from(new Set(this.rows.map(getter))).sort();
            const all = document.createElement("option"); all.value = "All"; all.textContent = `${label}: All`; select.appendChild(all);
            values.forEach(v => { const o = document.createElement("option"); o.value = v; o.textContent = v; select.appendChild(o); });
            select.value = this.filters[key] || "All";
            select.addEventListener("change", () => { this.filters[key] = select.value; this.applyFilters(); });
            this.controls.appendChild(select);
        });
        const reset = document.createElement("button"); reset.textContent = "Reset filters"; reset.style.cssText = "border:1px solid #d7e0dc;border-radius:5px;background:#fff;padding:4px 8px;font-size:10px;color:#42534d;cursor:pointer";
        reset.addEventListener("click", () => { this.filters = { category: "All", owner: "All", status: "All" }; this.renderControls(); this.applyFilters(); });
        this.controls.appendChild(reset);
    }

    private applyFilters(): void {
        this.filteredRows = this.rows.filter(r =>
            (this.filters.category === "All" || r.category === this.filters.category) &&
            (this.filters.owner === "All" || r.owner === this.filters.owner) &&
            (this.filters.status === "All" || this.effectiveStatus(r) === this.filters.status)
        );
        this.renderTimeline();
    }

    private renderTimeline(): void {
        this.clear(this.scroll);
        if (!this.filteredRows.length) { this.showEmpty("No tasks match the selected filters."); return; }
        const left = 365, minTimeline = 650, width = Math.max(minTimeline, this.scroll.clientWidth - left);
        const allDates: Date[] = [];
        this.filteredRows.forEach(r => [r.start, r.end, r.plannedReview, r.reviewCompleted, r.taskCompleted].forEach(d => { if (d) allDates.push(d); }));
        allDates.push(new Date());
        let min = Math.min(...allDates.map(d => d.getTime())); let max = Math.max(...allDates.map(d => d.getTime()));
        const pad = Math.max(7 * 86400000, (max - min) * 0.06); min -= pad; max += pad;
        const minDate = new Date(min); minDate.setDate(1); minDate.setHours(0,0,0,0);
        const maxDate = new Date(max); maxDate.setDate(1); maxDate.setMonth(maxDate.getMonth()+1); maxDate.setHours(0,0,0,0);
        min = minDate.getTime(); max = maxDate.getTime();
        const x = (d: Date) => left + ((d.getTime() - min) / (max - min)) * width;
        const groups: { name: string; rows: TaskRow[] }[] = [];
        this.filteredRows.slice().sort((a,b) => a.category.localeCompare(b.category) || a.start.getTime()-b.start.getTime()).forEach(r => {
            let g = groups.find(z => z.name === r.category); if (!g) { g = { name:r.category, rows:[] }; groups.push(g); } g.rows.push(r);
        });
        const headerH = 52, groupH = 25, rowH = this.rowHeight;
        const totalRows = groups.reduce((n,g)=>n+g.rows.length,0);
        const height = headerH + groups.length*groupH + totalRows*rowH + 20;
        const svg = document.createElementNS(NS,"svg"); svg.setAttribute("width", String(left+width)); svg.setAttribute("height", String(height)); svg.setAttribute("viewBox",`0 0 ${left+width} ${height}`); svg.classList.add("cia-svg");
        const add = (tag:string, attrs:Record<string,string>, parent:Element=svg, content?:string) => { const el=document.createElementNS(NS,tag); Object.keys(attrs).forEach(k=>el.setAttribute(k,attrs[k])); if(content!==undefined) el.textContent=content; parent.appendChild(el); return el; };
        add("rect",{x:"0",y:"0",width:String(left+width),height:String(height),fill:"#ffffff"});
        add("rect",{x:"0",y:"0",width:String(left),height:String(height),fill:"#fbfcfb"});
        add("text",{x:"14",y:"32",fill:"#52635c","font-size":"11","font-weight":"700"},svg,"Project / Task");
        add("text",{x:"215",y:"32",fill:"#52635c","font-size":"10","font-weight":"700"},svg,"Owner");
        add("text",{x:"285",y:"32",fill:"#52635c","font-size":"10","font-weight":"700"},svg,"Status");
        add("text",{x:"335",y:"32",fill:"#52635c","font-size":"10","font-weight":"700"},svg,"Days");
        const month = new Date(min); month.setDate(1);
        while(month.getTime()<max){ const xx=x(month); add("line",{x1:String(xx),y1:"0",x2:String(xx),y2:String(height),stroke:"#e6ece8","stroke-width":"1"}); add("text",{x:String(xx+5),y:"17",fill:"#52635c","font-size":"10","font-weight":"700"},svg,month.toLocaleDateString(undefined,{month:"long",year:"numeric"})); const w=new Date(month); w.setDate(w.getDate()+7); while(w.getMonth()===month.getMonth() && w.getTime()<max){ const wx=x(w); add("line",{x1:String(wx),y1:"34",x2:String(wx),y2:String(height),stroke:"#f0f3f1","stroke-width":"1"}); add("text",{x:String(wx+3),y:"46",fill:"#84918b","font-size":"8"},svg,w.toLocaleDateString(undefined,{month:"short",day:"numeric"})); w.setDate(w.getDate()+7); } month.setMonth(month.getMonth()+1); }
        add("line",{x1:String(left),y1:"0",x2:String(left),y2:String(height),stroke:"#dce5e0"});
        const todayX=x(new Date()); add("line",{x1:String(todayX),y1:"0",x2:String(todayX),y2:String(height-8),stroke:"#547d70","stroke-width":"1.5","stroke-dasharray":"5 4"});
        add("rect",{x:String(todayX-20),y:"1",width:"40",height:"17",rx:"4",fill:"#547d70"}); add("text",{x:String(todayX),y:"13",fill:"#fff","font-size":"8","font-weight":"700","text-anchor":"middle"},svg,"TODAY");
        let y=headerH;
        groups.forEach(g=>{
            add("rect",{x:"0",y:String(y),width:String(left+width),height:String(groupH),fill:"#e8f1ed"});
            add("text",{x:"13",y:String(y+17),fill:"#315b4d","font-size":"10","font-weight":"700"},svg,"▾  "+g.name);
            y+=groupH;
            g.rows.forEach(r=>{
                const status=this.effectiveStatus(r); const color=COLORS[status]||"#8a9690"; const cy=y+rowH/2;
                add("line",{x1:"0",y1:String(y+rowH),x2:String(left+width),y2:String(y+rowH),stroke:"#edf1ef"});
                add("text",{x:"24",y:String(cy+3),fill:"#34463f","font-size":"9.5"},svg,this.truncate(r.task,31));
                add("text",{x:"215",y:String(cy+3),fill:"#65736d","font-size":"9"},svg,this.truncate(r.owner,12));
                const badgeW=Math.min(78,Math.max(48,status.length*5.3+12));
                add("rect",{x:"278",y:String(cy-9),width:String(badgeW),height:"18",rx:"5",fill:color,opacity:"0.16"});
                add("text",{x:String(278+badgeW/2),y:String(cy+3),fill:color,"font-size":"8","font-weight":"700","text-anchor":"middle"},svg,this.truncate(status,13));
                const days=Math.ceil((r.end.getTime()-new Date().setHours(0,0,0,0))/86400000);
                add("text",{x:"335",y:String(cy+3),fill:days<0?"#c94d54":"#65736d","font-size":"9"},svg,r.taskCompleted?"—":`${days}d`);
                const sx=x(r.start), ex=x(r.end), bw=Math.max(4,ex-sx);
                add("rect",{x:String(sx),y:String(cy-this.barThickness/2),width:String(bw),height:String(this.barThickness),rx:"3",fill:color,opacity:"0.24"});
                const elapsed=Math.max(0,Math.min(1,(Date.now()-r.start.getTime())/Math.max(1,r.end.getTime()-r.start.getTime())));
                add("rect",{x:String(sx),y:String(cy-this.barThickness/2),width:String(Math.max(0,bw*elapsed)),height:String(this.barThickness),rx:"3",fill:color});
                if(this.showPercentages && bw>52){ add("text",{x:String(sx+Math.max(25,bw*elapsed/2)),y:String(cy+3),fill:"#ffffff","font-size":"8","font-weight":"700","text-anchor":"middle"},svg,`${Math.round(elapsed*100)}%`); }
                // Business deadline diamond.
                this.diamond(add,ex,cy,5,"#299C96","Deadline");
                // Planned review diamond.
                if(r.plannedReview){ const px=x(r.plannedReview); this.diamond(add,px,cy,5,"#D6A52A",`${r.reviewId} | Planned review ${this.fmt(r.plannedReview)}`); if(this.showLabels) add("text",{x:String(px+7),y:String(cy-7),fill:"#9b741c","font-size":"8"},svg,`IR ${this.fmt(r.plannedReview)}`); }
                if(r.reviewCompleted){ const px=x(r.reviewCompleted); add("circle",{cx:String(px),cy:String(cy),r:"5",fill:"#3978C6",stroke:"#fff","stroke-width":"1.5"}); add("title",{},svg,`Review completed ${this.fmt(r.reviewCompleted)}`); if(this.showLabels) add("text",{x:String(px+7),y:String(cy+12),fill:"#3978C6","font-size":"8"},svg,`Reviewed ${this.fmt(r.reviewCompleted)}`); }
                if(r.taskCompleted){ const px=x(r.taskCompleted); add("circle",{cx:String(px),cy:String(cy),r:"7",fill:"#426B5B",stroke:"#fff","stroke-width":"1.5"}); add("text",{x:String(px),y:String(cy+3),fill:"#fff","font-size":"9","font-weight":"700","text-anchor":"middle"},svg,"✓"); add("title",{},svg,`Task completed ${this.fmt(r.taskCompleted)}`); if(this.showLabels) add("text",{x:String(px+9),y:String(cy+3),fill:"#426B5B","font-size":"8"},svg,`Done ${this.fmt(r.taskCompleted)}`); }
                if(status==="OVERDUE" && !r.taskCompleted && new Date()>r.end){ add("line",{x1:String(ex+3),y1:String(cy),x2:String(todayX),y2:String(cy),stroke:"#D65B60","stroke-width":"2","stroke-dasharray":"4 3"}); add("text",{x:String(Math.min(todayX,ex+15)),y:String(cy-8),fill:"#D65B60","font-size":"8"},svg,"⚠"); }
                const hit=add("rect",{x:"0",y:String(y),width:String(left+width),height:String(rowH),fill:"transparent",cursor:"pointer"});
                const title=add("title",{},hit,`${r.task}\nOwner: ${r.owner}\nRequestor: ${r.requestor}\nStatus: ${status}\nStart: ${this.fmt(r.start)}\nDeadline: ${this.fmt(r.end)}\nPlanned review: ${this.fmt(r.plannedReview)}\nReview completed: ${this.fmt(r.reviewCompleted)}\nTask completed: ${this.fmt(r.taskCompleted)}\nPriority: ${r.priority}`);
                hit.addEventListener("click",(ev:MouseEvent)=>{ if(r.selectionId){ this.selectionManager.select(r.selectionId,ev.ctrlKey).then(ids=>{ this.selectedKeys=new Set(ids.map(id=>(id as powerbi.visuals.ISelectionId).getKey())); }); } });
                y+=rowH;
            });
        });
        this.scroll.appendChild(svg);
    }

    private diamond(add:(tag:string,attrs:Record<string,string>,parent?:Element,content?:string)=>Element,x:number,y:number,size:number,color:string,label:string):void {
        const el=add("polygon",{points:`${x},${y-size} ${x+size},${y} ${x},${y+size} ${x-size},${y}`,fill:color,stroke:"#fff","stroke-width":"1"});
        const title=document.createElementNS(NS,"title"); title.textContent=label; el.appendChild(title);
    }

    private renderLegend(): void {
        this.clear(this.legend);
        const items: [string, string, boolean][] = [
            ["#299C96", "In Progress", true], ["#3978C6", "Testing", true], ["#D65B60", "Overdue", true], ["#426B5B", "Completed", true],
            ["", "◆ Business deadline", false], ["#D6A52A", "◆ Planned review", false], ["#3978C6", "● Review completed", false],
            ["#426B5B", "●✓ Task completed", false], ["", "┄ Overdue extension", false], ["", "Bar shading = elapsed schedule time", false]
        ];
        items.forEach(([color, text, dot]) => {
            const span = document.createElement("span");
            if (dot) { const d = document.createElement("i"); d.className = "cia-dot"; d.style.background = color; span.appendChild(d); }
            else if (color) span.style.color = color;
            span.appendChild(document.createTextNode(text)); this.legend.appendChild(span);
        });
    }

    private clear(el: HTMLElement): void { while (el.firstChild) el.removeChild(el.firstChild); }
    private showEmpty(message: string): void {
        this.clear(this.scroll);
        const d = document.createElement("div"); d.className = "cia-empty"; d.textContent = message; this.scroll.appendChild(d);
    }
    private fmt(d?: Date): string { return d ? d.toLocaleDateString(undefined,{day:"2-digit",month:"short",year:"numeric"}) : "Not recorded"; }
    private truncate(s:string,n:number):string { return s.length>n?s.slice(0,n-1)+"…":s; }
}
