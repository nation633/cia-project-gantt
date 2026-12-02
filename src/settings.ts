/*
 *  CIA Project Gantt - format pane model (formatting model API).
 *  Every text size has a minimum of 10 (validators here, clamped again in code).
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
function text(name: string, displayName: string, value: string, placeholder = ""): formattingSettings.TextInput {
    return new formattingSettings.TextInput({ name, displayName, value, placeholder });
}
function dropdown(name: string, displayName: string, items: powerbi.IEnumMember[], index = 0, description?: string): formattingSettings.ItemDropdown {
    return new formattingSettings.ItemDropdown({ name, displayName, items, value: items[index], description });
}
/** Font control: family + size (min 10) + optional bold/italic. Property names are prefixed so several fit in one card. */
function font(prefix: string, displayName: string, size = MIN_FONT, bold = false): formattingSettings.FontControl {
    return new formattingSettings.FontControl({
        name: prefix + "Font",
        displayName,
        fontFamily: new formattingSettings.FontPicker({ name: prefix + "FontFamily", value: DEFAULT_FONT }),
        fontSize: new formattingSettings.NumUpDown({ name: prefix + "FontSize", value: size, options: range(MIN_FONT, 40) }),
        bold: new formattingSettings.ToggleSwitch({ name: prefix + "Bold", value: bold }),
        italic: new formattingSettings.ToggleSwitch({ name: prefix + "Italic", value: false })
    });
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
    { value: "inside", displayName: "Inside bar" },
    { value: "right", displayName: "Right of bar" }
];
const LEGEND_POSITIONS: powerbi.IEnumMember[] = [
    { value: "bottom", displayName: "Bottom" },
    { value: "top", displayName: "Top" }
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
    showFieldFilters = toggle("showFieldFilters", "Show Team / Analyst / Status filters", true);
    showAsOf = toggle("showAsOf", "Show 'As of' date", true);
    font = font("filter", "Font", MIN_FONT);
    fontColor = color("fontColor", "Text colour", "#42534D");
    background = color("background", "Background", "#FFFFFF");
    controlBorder = color("controlBorder", "Control border", "#D7E0DC");
    name = "dateFilter";
    displayName = "Date range filter";
    slices: Slice[] = [this.rangeMode, this.rangeStart, this.rangeEnd, this.zoomToRange, this.showFieldFilters, this.showAsOf, this.font, this.fontColor, this.background, this.controlBorder];
}

/* ---------------- Columns ---------------- */
export const COLUMN_KEYS = ["task", "owner", "status", "days", "requestor", "priority", "start", "end"] as const;
export type ColumnKey = typeof COLUMN_KEYS[number];
const COLUMN_DEFAULTS: Record<ColumnKey, { header: string; width: number; show: boolean }> = {
    task: { header: "Project / Task", width: 200, show: true },
    owner: { header: "Owner", width: 80, show: true },
    status: { header: "Status", width: 90, show: true },
    days: { header: "Days", width: 50, show: true },
    requestor: { header: "Requestor", width: 90, show: false },
    priority: { header: "Priority", width: 70, show: false },
    start: { header: "Start", width: 80, show: false },
    end: { header: "Deadline", width: 80, show: false }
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
    gridWidth = num("gridWidth", "Fixed grid width (px)", 420, 0, 2000, "Used when Grid width = Fixed. Set 0 to hide the grid.");
    allowResize = toggle("allowResize", "Drag column borders to resize", true, "Drag the header borders on the visual; the width is saved to the report.");
    taskOverflow = dropdown("taskOverflow", "Long task names", OVERFLOW_ITEMS, 0);
    cellPadding = num("cellPadding", "Cell padding (px)", 6, 0, 30);
    cols: Record<ColumnKey, ColumnSlices> = COLUMN_KEYS.reduce((acc, k, i) => { acc[k] = columnSlices(k, i); return acc; }, {} as Record<ColumnKey, ColumnSlices>);
    name = "columns";
    displayName = "Columns";
    groups: Group[] = [
        new Group({ name: "columnsLayout", displayName: "Grid layout", slices: [this.widthMode, this.gridWidth, this.allowResize, this.taskOverflow, this.cellPadding] }),
        ...COLUMN_KEYS.map(k => new Group({ name: k + "Column", displayName: COLUMN_GROUP_NAMES[k], slices: [this.cols[k].show, this.cols[k].width, this.cols[k].order, this.cols[k].header, this.cols[k].align] }))
    ];
}

/* ---------------- Grid & rows ---------------- */
class GridCard extends CompositeCard {
    headerFont = font("header", "Font", MIN_FONT, true);
    headerColor = color("headerColor", "Text colour", "#52635C");
    headerBackground = color("headerBackground", "Background", "#F3F6F4");
    rowFont = font("row", "Font", MIN_FONT);
    rowColor = color("rowColor", "Text colour", "#34463F");
    rowBackground = color("rowBackground", "Background", "#FFFFFF");
    banding = toggle("banding", "Row banding", true);
    bandColor = color("bandColor", "Banding colour", "#F7FAF8");
    showRowLines = toggle("showRowLines", "Row lines", true);
    rowLineColor = color("rowLineColor", "Row line colour", "#EDF1EF");
    showGroups = toggle("showGroups", "Group by Category / Team", true);
    groupFont = font("group", "Font", MIN_FONT, true);
    groupColor = color("groupColor", "Text colour", "#315B4D");
    groupBackground = color("groupBackground", "Background", "#E8F1ED");
    background = color("background", "Visual background", "#F7F9F8");
    gridBackground = color("gridBackground", "Grid (left) background", "#FBFCFB");
    borderColor = color("borderColor", "Grid / timeline divider", "#DCE5E0");
    showBorder = toggle("showBorder", "Outer border", false);
    outerBorderColor = color("outerBorderColor", "Outer border colour", "#DCE5E0");
    name = "grid";
    displayName = "Grid, rows & background";
    groups: Group[] = [
        new Group({ name: "gridHeader", displayName: "Column headers", slices: [this.headerFont, this.headerColor, this.headerBackground] }),
        new Group({ name: "gridRows", displayName: "Rows", slices: [this.rowFont, this.rowColor, this.rowBackground, this.banding, this.bandColor, this.showRowLines, this.rowLineColor] }),
        new Group({ name: "gridGroups", displayName: "Group rows", slices: [this.showGroups, this.groupFont, this.groupColor, this.groupBackground] }),
        new Group({ name: "gridBorders", displayName: "Borders & background", slices: [this.background, this.gridBackground, this.borderColor, this.showBorder, this.outerBorderColor] })
    ];
}

/* ---------------- Layout ---------------- */
class LayoutCard extends SimpleCard {
    rowHeight = num("rowHeight", "Row height (px)", 30, 18, 120);
    barHeight = num("barHeight", "Bar height (px)", 13, 4, 60);
    groupRowHeight = num("groupRowHeight", "Group row height (px)", 24, 16, 80);
    padding = num("padding", "Outer padding (px)", 10, 0, 40);
    minTimelineWidth = num("minTimelineWidth", "Minimum timeline width (px)", 500, 100, 4000);
    barRadius = num("barRadius", "Bar corner radius", 3, 0, 20);
    name = "layout";
    displayName = "Layout";
    slices: Slice[] = [this.rowHeight, this.barHeight, this.groupRowHeight, this.padding, this.minTimelineWidth, this.barRadius];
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
    markerSize = num("markerSize", "Marker size (px)", 5, 2, 20);
    showLabels = toggle("showLabels", "Marker labels", true);
    labelFont = font("markerLabel", "Label font", MIN_FONT);
    name = "markers";
    displayName = "Milestones & markers";
    slices: Slice[] = [this.showDeadline, this.deadlineColor, this.showPlannedReview, this.plannedReviewColor, this.showReviewDone, this.reviewDoneColor, this.showTaskDone, this.taskDoneColor, this.showOverdue, this.overdueColor, this.markerSize, this.showLabels, this.labelFont];
}

/* ---------------- Timeline ---------------- */
class TimelineCard extends CompositeCard {
    monthFormat = dropdown("monthFormat", "Month label format", MONTH_FORMATS, 0);
    weekFormat = dropdown("weekFormat", "Week label format", WEEK_FORMATS, 1);
    axisFont = font("axis", "Font", MIN_FONT, true);
    axisColor = color("axisColor", "Text colour", "#52635C");
    axisBackground = color("axisBackground", "Header background", "#F3F6F4");
    padDays = num("padDays", "Padding either side (days)", 7, 0, 120);
    showToday = toggle("showToday", "Today line", true);
    todayColor = color("todayColor", "Today line colour", "#547D70");
    showTodayLabel = toggle("showTodayLabel", "TODAY label", true);
    showMonthLines = toggle("showMonthLines", "Month gridlines", true);
    monthLineColor = color("monthLineColor", "Month gridline colour", "#E6ECE8");
    showWeekLines = toggle("showWeekLines", "Week gridlines", true);
    weekLineColor = color("weekLineColor", "Week gridline colour", "#F0F3F1");
    name = "timeline";
    displayName = "Timeline";
    groups: Group[] = [
        new Group({ name: "timelineAxis", displayName: "Axis", slices: [this.monthFormat, this.weekFormat, this.axisFont, this.axisColor, this.axisBackground, this.padDays] }),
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
    color = color("color", "Colour (inside)", "#FFFFFF");
    outsideColor = color("outsideColor", "Colour (right of bar)", "#34463F");
    font = font("label", "Font", MIN_FONT, true);
    name = "dataLabels";
    displayName = "Data labels";
    slices: Slice[] = [this.content, this.position, this.color, this.outsideColor, this.font];
}

/* ---------------- KPI cards ---------------- */
class KpiCard extends SimpleCard {
    show = toggle("show", "Show KPI cards", true);
    topLevelSlice = this.show;
    labelFont = font("kpiLabel", "Label font", MIN_FONT);
    valueFontSize = num("valueFontSize", "Value text size", 18, MIN_FONT, 60);
    labelColor = color("labelColor", "Label colour", "#60716B");
    background = color("background", "Card background", "#FFFFFF");
    borderColor = color("borderColor", "Card border", "#DCE7E2");
    name = "kpis";
    displayName = "KPI cards";
    slices: Slice[] = [this.labelFont, this.valueFontSize, this.labelColor, this.background, this.borderColor];
}

/* ---------------- Legend ---------------- */
class LegendCard extends SimpleCard {
    show = toggle("show", "Show legend", true);
    topLevelSlice = this.show;
    position = dropdown("position", "Position", LEGEND_POSITIONS, 0);
    font = font("legend", "Font", MIN_FONT);
    color = color("color", "Text colour", "#64736D");
    name = "legend";
    displayName = "Legend";
    slices: Slice[] = [this.position, this.font, this.color];
}

export class VisualSettings extends formattingSettings.Model {
    dateFilter = new DateFilterCard();
    columns = new ColumnsCard();
    layout = new LayoutCard();
    grid = new GridCard();
    statusColors = new StatusColorsCard();
    markers = new MarkersCard();
    timeline = new TimelineCard();
    dataLabels = new DataLabelsCard();
    kpis = new KpiCard();
    legend = new LegendCard();
    cards = [this.dateFilter, this.columns, this.layout, this.grid, this.statusColors, this.markers, this.timeline, this.dataLabels, this.kpis, this.legend];
}

/** Resolved font: family (default Calibri) and size clamped to the minimum of 10. */
export interface FontSpec { family: string; size: number; bold: boolean; italic: boolean; }
export function fontSpec(f: formattingSettings.FontControl): FontSpec {
    const fam = (f.fontFamily.value || "").trim();
    return {
        family: !fam || fam === DEFAULT_FONT ? DEFAULT_FONT_CSS : (fam.indexOf(",") >= 0 ? fam : fam + ", " + DEFAULT_FONT_CSS),
        size: Math.max(MIN_FONT, Number(f.fontSize.value) || MIN_FONT),
        bold: !!(f.bold && f.bold.value),
        italic: !!(f.italic && f.italic.value)
    };
}
