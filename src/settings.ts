/*
 *  CIA Project Gantt - format pane model (formatting model API).
 *  All text sizes live in the "Text sizes" card (min 10, clamped again in code); font cards only hold family / bold / italic.
 */
"use strict";

import powerbi from "powerbi-visuals-api";
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";
import { dataViewWildcard } from "powerbi-visuals-utils-dataviewutils";

import SimpleCard = formattingSettings.SimpleCard;
import CompositeCard = formattingSettings.CompositeCard;
import Group = formattingSettings.Group;
import Slice = formattingSettings.Slice;

export const MIN_FONT = 10;
export const DEFAULT_FONT = "Calibri";
export const DEFAULT_FONT_CSS = "Calibri, 'Segoe UI', Arial, sans-serif";
/** Default dark text colour used across the visual. */
export const TEXT_DARK = "#252423";

function range(min: number, max: number): powerbi.visuals.NumUpDownFormat {
    return { minValue: { type: powerbi.visuals.ValidatorType.Min, value: min }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: max } };
}
function num(name: string, displayName: string, value: number, min: number, max: number, description?: string): formattingSettings.NumUpDown {
    return new formattingSettings.NumUpDown({ name, displayName, value, description, options: range(min, max) });
}
function toggle(name: string, displayName: string, value: boolean, description?: string): formattingSettings.ToggleSwitch {
    return new formattingSettings.ToggleSwitch({ name, displayName, value, description });
}
function color(name: string, displayName: string, value: string, description?: string): formattingSettings.ColorPicker {
    return new formattingSettings.ColorPicker({ name, displayName, value: { value }, description });
}
function text(name: string, displayName: string, value: string, placeholder = "", description?: string): formattingSettings.TextInput {
    return new formattingSettings.TextInput({ name, displayName, value, placeholder, description });
}
function dropdown(name: string, displayName: string, items: powerbi.IEnumMember[], index = 0, description?: string): formattingSettings.ItemDropdown {
    return new formattingSettings.ItemDropdown({ name, displayName, items, value: items[index], description });
}
/** Font style (family + bold + italic). Sizes are set in the "Text sizes" card so they are easy to find. */
export interface FontStyle {
    family: formattingSettings.FontPicker;
    bold: formattingSettings.ToggleSwitch;
    italic: formattingSettings.ToggleSwitch;
    slices: Slice[];
}
function fontStyle(prefix: string, bold = false): FontStyle {
    const family = new formattingSettings.FontPicker({ name: prefix + "FontFamily", displayName: "Font family", value: DEFAULT_FONT });
    const b = toggle(prefix + "Bold", "Bold", bold);
    const i = toggle(prefix + "Italic", "Italic", false);
    return { family, bold: b, italic: i, slices: [family, b, i] };
}

export const RANGE_ITEMS: powerbi.IEnumMember[] = [
    { value: "all", displayName: "All dates" },
    { value: "past3", displayName: "Past 3 months" },
    { value: "past6", displayName: "Past 6 months" },
    { value: "custom", displayName: "Custom range" }
];
const WIDTH_MODES: powerbi.IEnumMember[] = [
    { value: "auto", displayName: "Auto (sum of column widths)" },
    { value: "fixed", displayName: "Fixed total width (columns scale to fit)" }
];
const OVERFLOW_ITEMS: powerbi.IEnumMember[] = [
    { value: "truncate", displayName: "Truncate with \u2026" },
    { value: "wrap", displayName: "Word wrap (taller rows)" }
];
export const MONTH_FORMATS: powerbi.IEnumMember[] = [
    { value: "MMMM yyyy", displayName: "January 2026" },
    { value: "MMM yyyy", displayName: "Jan 2026" },
    { value: "MMM yy", displayName: "Jan 26" },
    { value: "MM/yyyy", displayName: "01/2026" }
];
export const WEEK_FORMATS: powerbi.IEnumMember[] = [
    { value: "d MMM", displayName: "5 Jan" },
    { value: "MMM d", displayName: "Jan 5" },
    { value: "dd/MM", displayName: "05/01" },
    { value: "MM/dd", displayName: "01/05" },
    { value: "week", displayName: "Week number (W2)" },
    { value: "none", displayName: "Hide week row" }
];
const LABEL_CONTENT: powerbi.IEnumMember[] = [
    { value: "elapsed", displayName: "Elapsed time %" },
    { value: "daysLeft", displayName: "Days left" },
    { value: "duration", displayName: "Duration (days)" },
    { value: "dates", displayName: "Start \u2013 end dates" },
    { value: "end", displayName: "End date" },
    { value: "task", displayName: "Task name" },
    { value: "status", displayName: "Status" }
];
const LABEL_POSITIONS: powerbi.IEnumMember[] = [
    { value: "inside", displayName: "Inside bar (moves outside if it does not fit)" },
    { value: "right", displayName: "Right of bar" }
];
const LEGEND_POSITIONS: powerbi.IEnumMember[] = [
    { value: "bottom", displayName: "Bottom" },
    { value: "top", displayName: "Top" }
];
const KPI_AGGREGATIONS: powerbi.IEnumMember[] = [
    { value: "auto", displayName: "Auto (constant = first, otherwise sum)" },
    { value: "sum", displayName: "Sum" }, { value: "average", displayName: "Average" },
    { value: "minimum", displayName: "Minimum" }, { value: "maximum", displayName: "Maximum" },
    { value: "first", displayName: "First non-blank" }
];
export const ALIGN_ITEMS: powerbi.IEnumMember[] = [
    { value: "left", displayName: "Left" },
    { value: "center", displayName: "Center" },
    { value: "right", displayName: "Right" }
];

/* ---------------- Date range filter ---------------- */
class DateFilterCard extends SimpleCard {
    show = toggle("show", "Show filter bar", true);
    topLevelSlice = this.show;
    rangeMode = dropdown("rangeMode", "Date range", RANGE_ITEMS, 0, "Shows tasks whose Start..End overlaps the range. Past N months = today minus N months to today.");
    rangeStart = text("rangeStart", "Custom start (yyyy-mm-dd)", "", "2026-01-01");
    rangeEnd = text("rangeEnd", "Custom end (yyyy-mm-dd)", "", "2026-12-31");
    zoomToRange = toggle("zoomToRange", "Zoom timeline to range", true);
    showFieldFilters = toggle("showFieldFilters", "Show Team / Team Manager / Requestor / Analyst / Status filters", true, "Team Manager and Requestor only appear when a field is bound to the well and at least one row has a value.");
    showAsOf = toggle("showAsOf", "Show 'As of' date", true);
    font = fontStyle("filter");
    fontColor = color("fontColor", "Text colour", TEXT_DARK);
    background = color("background", "Background", "#FFFFFF");
    controlBorder = color("controlBorder", "Control border", "#7C9A8D");
    name = "dateFilter";
    displayName = "Date range filter";
    slices: Slice[] = [this.rangeMode, this.rangeStart, this.rangeEnd, this.zoomToRange, this.showFieldFilters, this.showAsOf, ...this.font.slices, this.fontColor, this.background, this.controlBorder];
}

/* ---------------- Columns ---------------- */
export const COLUMN_KEYS = ["task", "owner", "status", "days", "requestor", "priority", "start", "end"] as const;
export type ColumnKey = typeof COLUMN_KEYS[number];
const COLUMN_DEFAULTS: Record<ColumnKey, { header: string; width: number; show: boolean }> = {
    task: { header: "Project / Task", width: 260, show: true },
    owner: { header: "Owner", width: 110, show: true },
    status: { header: "Status", width: 110, show: true },
    days: { header: "Days", width: 64, show: true },
    requestor: { header: "Requestor", width: 110, show: true },
    priority: { header: "Priority", width: 80, show: false },
    start: { header: "Start", width: 100, show: false },
    end: { header: "Deadline", width: 100, show: false }
};
export interface ColumnSlices {
    show: formattingSettings.ToggleSwitch;
    width: formattingSettings.NumUpDown;
    order: formattingSettings.NumUpDown;
    header: formattingSettings.TextInput;
    align: formattingSettings.ItemDropdown;
}
function columnSlices(key: ColumnKey, index: number): ColumnSlices {
    const d = COLUMN_DEFAULTS[key];
    return {
        show: toggle(key + "Show", "Show column", d.show),
        width: num(key + "Width", "Width (px)", d.width, 20, 800),
        order: num(key + "Order", "Order (1 = leftmost)", index + 1, 1, COLUMN_KEYS.length),
        header: text(key + "Header", "Header text", d.header),
        align: dropdown(key + "Align", "Alignment", ALIGN_ITEMS, key === "days" ? 2 : 0)
    };
}
const COLUMN_GROUP_NAMES: Record<ColumnKey, string> = {
    task: "Task column", owner: "Owner column", status: "Status column", days: "Days left column",
    requestor: "Requestor column", priority: "Priority column", start: "Start date column", end: "Deadline column"
};
class ColumnsCard extends CompositeCard {
    widthMode = dropdown("widthMode", "Grid width", WIDTH_MODES, 0);
    gridWidth = num("gridWidth", "Fixed grid width (px)", 560, 0, 2000, "Used when Grid width = Fixed. Set 0 to hide the grid.");
    allowResize = toggle("allowResize", "Drag column borders to resize", true, "Drag the header borders on the visual; the width is saved to the report.");
    taskOverflow = dropdown("taskOverflow", "Long task names", OVERFLOW_ITEMS, 0);
    cellPadding = num("cellPadding", "Cell padding (px)", 8, 0, 30);
    additionalColumnConfig = text("additionalColumnConfig", "Additional column layout (JSON)", "{}", "{}", "Optional JSON by field key: {\"table.column\":{\"header\":\"Label\",\"width\":140,\"order\":8}}. Columns can also be resized in the visual.");
    cols: Record<ColumnKey, ColumnSlices> = COLUMN_KEYS.reduce((acc, k, i) => { acc[k] = columnSlices(k, i); return acc; }, {} as Record<ColumnKey, ColumnSlices>);
    name = "columns";
    displayName = "Columns";
    groups: Group[] = [
        new Group({ name: "columnsLayout", displayName: "Grid layout", slices: [this.widthMode, this.gridWidth, this.allowResize, this.taskOverflow, this.cellPadding] }),
        new Group({ name: "additionalColumns", displayName: "Additional columns", slices: [this.additionalColumnConfig] }),
        ...COLUMN_KEYS.map(k => new Group({ name: k + "Column", displayName: COLUMN_GROUP_NAMES[k], slices: [this.cols[k].show, this.cols[k].width, this.cols[k].order, this.cols[k].header, this.cols[k].align] }))
    ];
}

/* ---------------- Grid & rows ---------------- */
class GridCard extends CompositeCard {
    headerFont = fontStyle("header", true);
    headerColor = color("headerColor", "Text colour", TEXT_DARK);
    headerBackground = color("headerBackground", "Background", "#E3EEE9");
    rowFont = fontStyle("row");
    rowColor = color("rowColor", "Text colour", TEXT_DARK);
    rowBackground = color("rowBackground", "Background", "#FFFFFF");
    banding = toggle("banding", "Row banding", true);
    bandColor = color("bandColor", "Banding colour", "#F7FAF8");
    showRowLines = toggle("showRowLines", "Row lines", true);
    rowLineColor = color("rowLineColor", "Row line colour", "#EDF1EF");
    showGroups = toggle("showGroups", "Group by Category / Team", true);
    groupFont = fontStyle("group", true);
    groupColor = color("groupColor", "Text colour", "#004B32");
    groupBackground = color("groupBackground", "Background", "#D5E5DC");
    background = color("background", "Visual background", "#F7F9F8");
    gridBackground = color("gridBackground", "Grid (left) background", "#FBFCFB");
    borderColor = color("borderColor", "Grid / timeline divider", "#DCE5E0");
    showBorder = toggle("showBorder", "Outer border", false);
    outerBorderColor = color("outerBorderColor", "Outer border colour", "#DCE5E0");
    name = "grid";
    displayName = "Grid, rows & background";
    groups: Group[] = [
        new Group({ name: "gridHeader", displayName: "Column headers", slices: [...this.headerFont.slices, this.headerColor, this.headerBackground] }),
        new Group({ name: "gridRows", displayName: "Rows", slices: [...this.rowFont.slices, this.rowColor, this.rowBackground, this.banding, this.bandColor, this.showRowLines, this.rowLineColor] }),
        new Group({ name: "gridGroups", displayName: "Group rows", slices: [this.showGroups, ...this.groupFont.slices, this.groupColor, this.groupBackground] }),
        new Group({ name: "gridBorders", displayName: "Borders & background", slices: [this.background, this.gridBackground, this.borderColor, this.showBorder, this.outerBorderColor] })
    ];
}

/* ---------------- Layout ---------------- */
class LayoutCard extends SimpleCard {
    rowHeight = num("rowHeight", "Minimum row height (px)", 36, 18, 160, "Rows grow automatically so the bar, the text and the row padding always fit.");
    rowPadding = num("rowPadding", "Row padding, top and bottom (px)", 7, 0, 40, "Space above and below the bar and the row text. Row height = max(minimum row height, bar or text height + 2 x padding).");
    barHeight = num("barHeight", "Bar height (px)", 22, 4, 80);
    groupRowHeight = num("groupRowHeight", "Group row height (px)", 28, 16, 100);
    padding = num("padding", "Outer padding (px)", 10, 0, 40);
    minTimelineWidth = num("minTimelineWidth", "Minimum timeline width (px)", 500, 100, 4000);
    barRadius = num("barRadius", "Bar corner radius", 3, 0, 20);
    name = "layout";
    displayName = "Layout";
    slices: Slice[] = [this.rowHeight, this.rowPadding, this.barHeight, this.groupRowHeight, this.padding, this.minTimelineWidth, this.barRadius];
}

/* ---------------- Text sizes (one place for every size) ---------------- */
class TextSizesCard extends SimpleCard {
    rowFontSize = num("rowFontSize", "Row text size (task, team, analyst, other columns)", 13, MIN_FONT, 40, "Size of the text in every grid row.");
    groupFontSize = num("groupFontSize", "Group row text size", 13, MIN_FONT, 40);
    headerFontSize = num("headerFontSize", "Column header text size", 12, MIN_FONT, 40);
    axisFontSize = num("axisFontSize", "Timeline axis text size (months, weeks, TODAY)", 12, MIN_FONT, 40);
    dataLabelFontSize = num("dataLabelFontSize", "Data label text size", 11, MIN_FONT, 40);
    markerLabelFontSize = num("markerLabelFontSize", "Marker label text size", 11, MIN_FONT, 40);
    overdueFontSize = num("overdueFontSize", "Overdue days label text size", 11, MIN_FONT, 40);
    kpiLabelFontSize = num("kpiLabelFontSize", "KPI card label size", 12, MIN_FONT, 40);
    kpiValueFontSize = num("kpiValueFontSize", "KPI card value size", 22, MIN_FONT, 80);
    filterFontSize = num("filterFontSize", "Filter font size (Team, Team Manager, Analyst, Status, dates)", 13, MIN_FONT, 40, "Text size of every slicer / filter in the filter bar. Control height grows with it (about 30px at 13).");
    legendFontSize = num("legendFontSize", "Legend text size", 12, MIN_FONT, 40);
    name = "textSizes";
    displayName = "Text sizes";
    slices: Slice[] = [this.rowFontSize, this.groupFontSize, this.headerFontSize, this.axisFontSize, this.dataLabelFontSize, this.markerLabelFontSize, this.overdueFontSize, this.kpiLabelFontSize, this.kpiValueFontSize, this.filterFontSize, this.legendFontSize];
}

/* ---------------- Status colours ---------------- */
class StatusColorsCard extends SimpleCard {
    inProgress = color("inProgress", "In Progress", "#299C96");
    testing = color("testing", "Testing", "#3978C6");
    overdue = color("overdue", "Overdue", "#D65B60");
    completed = color("completed", "Completed", "#426B5B");
    parkingLot = color("parkingLot", "Parking Lot", "#D6A52A");
    terminated = color("terminated", "Terminated", "#8B5960");
    other = color("other", "Other statuses", "#8A9690");
    barOverride = new formattingSettings.ColorPicker({
        name: "barOverride",
        displayName: "Bar colour (fx)",
        description: "Use fx for conditional formatting per task (rules, gradient or field value). Rule results override the status colours.",
        value: { value: "#299C96" },
        selector: dataViewWildcard.createDataViewWildcardSelector(dataViewWildcard.DataViewWildcardMatchingOption.InstancesAndTotals),
        instanceKind: powerbi.VisualEnumerationInstanceKinds.ConstantOrRule
    });
    applyOverrideToAll = toggle("applyOverrideToAll", "Use bar colour for all bars", false, "When off, the constant bar colour is ignored and only fx rule results override the status colours.");
    remainingOpacity = num("remainingOpacity", "Remaining-time tint opacity %", 24, 0, 100);
    pillOpacity = num("pillOpacity", "Status pill fill opacity %", 16, 0, 100);
    name = "statusColors";
    displayName = "Status colours";
    slices: Slice[] = [this.inProgress, this.testing, this.overdue, this.completed, this.parkingLot, this.terminated, this.other, this.barOverride, this.applyOverrideToAll, this.remainingOpacity, this.pillOpacity];
}

/* ---------------- Markers ---------------- */
class MarkersCard extends SimpleCard {
    showDeadline = toggle("showDeadline", "Deadline diamond", true);
    deadlineColor = color("deadlineColor", "Deadline colour", "#299C96");
    showPlannedReview = toggle("showPlannedReview", "Planned review diamond", true);
    plannedReviewColor = color("plannedReviewColor", "Planned review colour", "#D6A52A");
    showReviewDone = toggle("showReviewDone", "Review completed circle", true);
    reviewDoneColor = color("reviewDoneColor", "Review completed colour", "#3978C6");
    showTaskDone = toggle("showTaskDone", "Task completed check", true);
    taskDoneColor = color("taskDoneColor", "Task completed colour", "#426B5B");
    showOverdue = toggle("showOverdue", "Overdue extension", true);
    overdueColor = color("overdueColor", "Overdue extension colour", "#D65B60");
    showOverdueLabel = toggle("showOverdueLabel", "Overdue days label ('N days overdue')", true, "Pill on the dotted overdue line showing how many days the task is past its deadline.");
    markerSize = num("markerSize", "Marker size (px)", 6, 2, 20);
    showLabels = toggle("showLabels", "Marker labels", true);
    labelFont = fontStyle("markerLabel");
    name = "markers";
    displayName = "Milestones & markers";
    slices: Slice[] = [this.showDeadline, this.deadlineColor, this.showPlannedReview, this.plannedReviewColor, this.showReviewDone, this.reviewDoneColor, this.showTaskDone, this.taskDoneColor, this.showOverdue, this.showOverdueLabel, this.overdueColor, this.markerSize, this.showLabels, ...this.labelFont.slices];
}

/* ---------------- Timeline ---------------- */
class TimelineCard extends CompositeCard {
    monthFormat = dropdown("monthFormat", "Month label format", MONTH_FORMATS, 0);
    weekFormat = dropdown("weekFormat", "Week label format", WEEK_FORMATS, 1);
    axisFont = fontStyle("axis", true);
    axisColor = color("axisColor", "Text colour", TEXT_DARK);
    axisBackground = color("axisBackground", "Header background", "#E3EEE9");
    padDays = num("padDays", "Padding either side (days)", 7, 0, 120);
    showToday = toggle("showToday", "Today line", true);
    todayColor = color("todayColor", "Today line colour", "#006341");
    showTodayLabel = toggle("showTodayLabel", "TODAY label", true);
    showMonthLines = toggle("showMonthLines", "Month gridlines", true);
    monthLineColor = color("monthLineColor", "Month gridline colour", "#CFDAD5");
    showWeekLines = toggle("showWeekLines", "Week gridlines", true);
    weekLineColor = color("weekLineColor", "Week gridline colour", "#E8EEEB");
    name = "timeline";
    displayName = "Timeline";
    groups: Group[] = [
        new Group({ name: "timelineAxis", displayName: "Axis", slices: [this.monthFormat, this.weekFormat, ...this.axisFont.slices, this.axisColor, this.axisBackground, this.padDays] }),
        new Group({ name: "timelineToday", displayName: "Today line", slices: [this.showToday, this.todayColor, this.showTodayLabel] }),
        new Group({ name: "timelineGridlines", displayName: "Gridlines", slices: [this.showMonthLines, this.monthLineColor, this.showWeekLines, this.weekLineColor] })
    ];
}

/* ---------------- Data labels ---------------- */
class DataLabelsCard extends SimpleCard {
    show = toggle("show", "Show data labels", true);
    topLevelSlice = this.show;
    content = dropdown("content", "Content", LABEL_CONTENT, 0);
    position = dropdown("position", "Position", LABEL_POSITIONS, 0);
    autoContrast = toggle("autoContrast", "Auto contrast inside labels", true, "White text on dark bars, dark text on light bars or on the light remaining-time tint.");
    color = color("color", "Colour (inside, when auto contrast is off)", "#FFFFFF");
    outsideColor = color("outsideColor", "Colour (outside bar)", TEXT_DARK);
    font = fontStyle("label", true);
    name = "dataLabels";
    displayName = "Data labels";
    slices: Slice[] = [this.content, this.position, this.autoContrast, this.color, this.outsideColor, ...this.font.slices];
}

/* ---------------- KPI cards ---------------- */
class KpiCard extends SimpleCard {
    show = toggle("show", "Show KPI cards", true);
    topLevelSlice = this.show;
    labelFont = fontStyle("kpiLabel");
    labelColor = color("labelColor", "Label colour", "#3B4742");
    background = color("background", "Card background", "#FFFFFF");
    borderColor = color("borderColor", "Card border", "#DCE7E2");
    showInProgress = toggle("showInProgress", "Show In Progress count", true);
    showTesting = toggle("showTesting", "Show Testing count", true);
    showOverdue = toggle("showOverdue", "Show Overdue count", true);
    showCompleted = toggle("showCompleted", "Show Completed count", true);
    aggregation = dropdown("aggregation", "Measure aggregation after visual filters", KPI_AGGREGATIONS, 0, "Use the task rows remaining after the date, team, analyst, requestor and status filters. Report slicers are applied by Power BI before rows arrive.");
    name = "kpis";
    displayName = "KPI cards";
    slices: Slice[] = [...this.labelFont.slices, this.labelColor, this.background, this.borderColor, this.showInProgress, this.showTesting, this.showOverdue, this.showCompleted, this.aggregation];
}

/* ---------------- Tooltips ---------------- */
class TooltipsCard extends SimpleCard {
    showTask = toggle("showTask", "Task", true);
    showOwner = toggle("showOwner", "Owner", true);
    showRequestor = toggle("showRequestor", "Requestor", true);
    showStatus = toggle("showStatus", "Status", true);
    showStart = toggle("showStart", "Start date", true);
    showDeadline = toggle("showDeadline", "Deadline date", true);
    deadlineLabel = text("deadlineLabel", "Deadline date label", "Deadline", "Deadline");
    showPlannedReview = toggle("showPlannedReview", "Planned review date", true);
    plannedReviewLabel = text("plannedReviewLabel", "Planned review date label", "IR date", "IR date");
    showReviewCompleted = toggle("showReviewCompleted", "Review completed date", true);
    showTaskCompleted = toggle("showTaskCompleted", "Task completed date", true);
    showPriority = toggle("showPriority", "Priority", true);
    showOverdue = toggle("showOverdue", "Overdue days", true);
    showExtraFields = toggle("showExtraFields", "Bound Tooltips fields", true);
    name = "tooltips";
    displayName = "Tooltips";
    slices: Slice[] = [this.showTask, this.showOwner, this.showRequestor, this.showStatus, this.showStart, this.showDeadline, this.deadlineLabel, this.showPlannedReview, this.plannedReviewLabel, this.showReviewCompleted, this.showTaskCompleted, this.showPriority, this.showOverdue, this.showExtraFields];
}

/* ---------------- Legend ---------------- */
class LegendCard extends SimpleCard {
    show = toggle("show", "Show legend", true);
    topLevelSlice = this.show;
    position = dropdown("position", "Position", LEGEND_POSITIONS, 0);
    font = fontStyle("legend");
    color = color("color", "Text colour", "#3B4742");
    name = "legend";
    displayName = "Legend";
    slices: Slice[] = [this.position, ...this.font.slices, this.color];
}

export class VisualSettings extends formattingSettings.Model {
    textSizes = new TextSizesCard();
    dateFilter = new DateFilterCard();
    columns = new ColumnsCard();
    layout = new LayoutCard();
    grid = new GridCard();
    statusColors = new StatusColorsCard();
    markers = new MarkersCard();
    timeline = new TimelineCard();
    dataLabels = new DataLabelsCard();
    kpis = new KpiCard();
    tooltips = new TooltipsCard();
    legend = new LegendCard();
    cards = [this.textSizes, this.dateFilter, this.columns, this.layout, this.grid, this.statusColors, this.markers, this.timeline, this.dataLabels, this.kpis, this.tooltips, this.legend];
}

/** Resolved font: family (default Calibri) and the size from the "Text sizes" card, clamped to the minimum of 10. */
export interface FontSpec { family: string; size: number; bold: boolean; italic: boolean; }
export function fontSpec(f: FontStyle, size: formattingSettings.NumUpDown | number, boldOverride?: boolean): FontSpec {
    const fam = (f.family.value || "").trim();
    const raw = typeof size === "number" ? size : Number(size.value);
    return {
        family: !fam || fam === DEFAULT_FONT ? DEFAULT_FONT_CSS : (fam.indexOf(",") >= 0 ? fam : fam + ", " + DEFAULT_FONT_CSS),
        size: Math.max(MIN_FONT, raw || MIN_FONT),
        bold: boldOverride !== undefined ? boldOverride : !!(f.bold && f.bold.value),
        italic: !!(f.italic && f.italic.value)
    };
}
