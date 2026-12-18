# CIA Project Gantt by Abenathi

A Power BI custom visual source project for the CIA Sales Request delivery overview.


## Packaged visual

A prebuilt `.pbiviz` for Power BI Desktop is attached to the [v1.3.1.0 release](https://github.com/nation633/cia-project-gantt/releases/tag/v1.3.1.0) and also kept in `packages/`. Import it with **Visualizations > ... > Import a visual from a file**.

## Format pane (v1.3.1.0)

Every text size has a minimum of 10 (the format pane rejects smaller values and the visual clamps them). The default font family is Calibri. Default sizes come from the Text sizes card (row text 13, headers 12, data labels 11, and so on).

| Card | What you can set |
|---|---|
| Text sizes | **One place for every size** (min 10): row text (task, team, analyst, other columns), group row, column header, timeline axis (months, weeks, TODAY), data labels, marker labels, overdue days label, KPI label and value, filter font size, legend |
| Date range filter | Show/hide the filter bar (Team, Team Manager, Analyst, Status, dates), default range (All dates, Past 3 months, Past 6 months, Custom), custom start/end, zoom the timeline to the range, show the Team/Analyst/Status filters, show the "As of" date, font, colours |
| Columns | Grid width (auto = sum of column widths, or a fixed total that scales the columns), drag-to-resize on/off, truncate or word-wrap long task names, cell padding. Per column (Task, Owner, Status, Days left, Requestor, Priority, Start, Deadline): show, width in px, order, header text and alignment. The Requestor column is shown by default when the Requestor field is bound and has values, and is hidden when the field is empty or unbound |
| Layout | Minimum row height, row padding (rows grow to fit bar + text + padding), bar height, group row height, outer padding, minimum timeline width, bar corner radius |
| Grid, rows & background | Column header font/colours, row font/colours, banding, row lines, group rows (on/off, font, colours), visual and grid backgrounds, divider and outer border |
| Status colours | One colour per status (In Progress, Testing, Overdue, Completed, Parking Lot, Terminated, other), **Bar colour (fx)** for conditional formatting, remaining-time tint and status pill opacity |
| Milestones & markers | Deadline, planned review, review completed, task completed and overdue extension (show + colour each), marker size, marker labels and their font |
| Timeline | Month and week label formats, axis font/colours, header background, padding, today line (show, colour, TODAY label), month/week gridlines and colours |
| Data labels | Show, auto contrast inside labels, content (elapsed %, days left, duration, dates, end date, task name, status), position, colours, font |
| KPI cards | Show, label font, value size, colours |
| Legend | Show, top or bottom, font, colour |

Drag a column border in the visual's header to resize it. The new width is saved in the report and also appears in the format pane.

## Date range filter

The filter bar at the top keeps tasks whose **Start..End overlaps** the chosen range: *All dates*, *Past 3 months* or *Past 6 months* (today minus 3/6 months to today), or a custom From/To range. Typing a date switches to *Custom range*. The selection is saved in the report, and the timeline zooms to the range unless you turn that off.

Team, Team Manager, Requestor, Analyst and Status dropdowns sit on the same bar and combine with the date range (AND). Each dropdown is *All* or a single value, the same as Team Manager. The Requestor and Team Manager filters (and the Requestor column) are hidden when the well is unbound or every row is blank.

## Field wells

Every well accepts **either a column or a DAX measure** (kind `GroupingOrMeasure`) and takes one field. There are no data-type restrictions, so numeric IDs and text-returning measures work too.

| Well | Required | Typical field |
|---|---|---|
| Task / Project Name | yes | `Project Name` |
| Start Date / Date Received | yes | `Date Received` |
| End Date / Business Deadline | yes | `Business Deadline` |
| Status / Status_1 | no | `Status_1` |
| Category / Team | no | `Team` |
| Owner / Analyst Name | no | `Analyst Name` |
| Requestor | no | `Requestor` |
| Planned Internal Review Date | no | `Internal Review Date` |
| Actual Internal Review Completion | no | `internal Review` |
| Actual Task Completion Date | no | `Date Completed` |
| Internal Review Identifier | no | `projectname` |
| Priority Level | no | `Priority Level` |

Date wells accept a date column (choose the plain date field, not *Date Hierarchy*, from the field's dropdown), or a measure that returns a date, ISO text, `yyyymmdd`, epoch milliseconds or an Excel/DAX date serial number.

## Changelog

- **1.4.0.0**: KPI cards now use the same local date/team/manager/requestor/analyst/status filters as the timeline. Added a multi-measure KPI field well, configurable status-count cards and measure aggregation (Auto, Sum, Average, Min, Max, First). Report/page slicers filter measure cards through the Power BI DataView. Added editable Power BI tooltips, independently configurable Deadline and IR date labels (mapped to End Date and Planned Internal Review Date respectively), optional custom Tooltips fields, and report-page tooltip support. Fixed the Windows paths in the CIA browser harness and added regression cases for KPI/tooltip behavior.
- **1.3.1.0**: Visualizations pane name is now **CIA Project Gantt by Abenathi**.
- **1.3.0.0**: Requestor is a grid column (width, show/hide, order, header, alignment, drag-resize) and a filter on the in-visual filter bar, combined with the date range and the other field filters. The column and filter hide when the field is unbound or empty. Default font family is Calibri again (minimum size 10, 1.2 default sizes kept).
- **1.1.0.0 (readability update)**: new *Text sizes* card; Arial and dark text by default; row height adapts to bar height, text size and row padding (defaults 36px rows, 22px bars, 13px row text, 11px labels); data labels placed inside the bar when they fit (auto contrast), else right of the bar, with collision detection (hidden labels stay in the tooltip); milestone labels are small pills placed only where free; every overdue task gets a dotted overdue line and an "N days overdue" pill; Team Manager well + filter (hidden when unbound); larger filter controls with a Filter font size setting.
- **1.1.0.0**: full format pane (formatting model) for colours, fonts (min 10, default Calibri), column widths/order/visibility, layout, timeline, markers, data labels, KPI cards and legend. Drag-to-resize columns. In-visual date range filter (All / Past 3 months / Past 6 months / Custom) that is saved in the report. Removed the in-visual title and subtitle. Ported robust date parsing, date-hierarchy handling and diagnostics.
- **1.0.1.0**: fixed the field wells so columns and DAX measures can be added (roles were `Grouping` only, with text-only type restrictions). Dates are parsed from dates, text, numbers and measures. The 7 lint errors (`innerHTML`) are gone. Added `test/` local harness.
- **1.0.0.0**: first release.

## Local test harness

After `pbiviz package`, run `PUPPETEER=<path to puppeteer-core> node test/run-harness.mjs` to render the bundle with column-based and measure-based table data views in headless Chrome. Pass a folder as the first argument to save screenshots (see `docs/screenshots/`).

## Included in this first build

- Four KPI cards: In Progress, Testing, Overdue and Completed
- Team, Analyst and Status filters inside the visual
- Team-grouped task list and shared SVG timeline coordinate system
- Planned bars from Start Date to End Date
- Elapsed scheduled-time shading and percentage labels
- Business deadline diamonds
- Planned internal review diamonds and optional labels
- Actual internal review completion circles and labels
- Actual task completion check markers and labels
- Today reference line and overdue dashed extensions
- Hover titles with task dates and ownership details
- Click-to-select task rows for Power BI cross-highlighting

The percentage is **elapsed scheduled time**, not actual work completed. The visual deliberately does not use the unreliable `% Completed` source field.

## Requirements

- Windows 10/11
- Node.js LTS (18 or 20 recommended for the Power BI visual tooling version used by your environment)
- Power BI Desktop
- Visual Studio Code (recommended)

## Install and package

Open PowerShell in this project folder:

```powershell
npm install
npm install -g powerbi-visuals-tools
pbiviz package
```

The packaged visual should be created in `dist/` as a `.pbiviz` file. Import it in Power BI Desktop using **Visualizations > ... > Import a visual from a file**.

If your organisation blocks unsigned/private custom visuals, your Power BI administrator may need to allow them. Only import custom visuals you trust.

## Field mapping for CIA Sales Request

| Visual field | CIA Sales Request field |
|---|---|
| Task / Project Name | `Project Name` (or your existing `ProjectName` field if that is the actual column) |
| Start Date | `Date Received` (or existing `Start Date` measure/column if that is what the current Gantt uses) |
| End Date | `Business Deadline` (or existing `Task END` if using the measure) |
| Status | `Status_1` |
| Category | `Team` |
| Owner | `Analyst Name` |
| Requestor | `Requestor` |
| Planned Internal Review | `Internal Review Date` |
| Actual Review Completion | `internal Review` |
| Actual Task Completion | `Date Completed` |
| Review Identifier | `projectname` |
| Priority | `Priority Level` |
| KPI measures (optional, up to 8) | Numeric DAX measures or numeric columns to display in measure cards |
| Tooltips (optional, up to 12) | Extra fields/measures to include in task tooltips |

**Note:** From 1.0.1.0 the Start Date and End Date wells accept either date columns or DAX measures that return dates. The optional fields can be left empty.

## KPI cards and tooltips (1.4.0.0)

Status counts can be individually enabled or hidden in **Format → KPI cards**. Add numeric measures to the **KPI measures** field well to display them as cards. **Auto** displays the first value when it is constant for all visible tasks; otherwise it sums values. Sum, Average, Minimum, Maximum and First non-blank can be selected explicitly. The values recalculate when Power BI report/page slicers filter the DataView, and when the visual's own date/team/manager/requestor/analyst/status filters change. Use measures whose result makes sense over visible task rows; for non-additive ratios, choose Average or First non-blank.

**Format → Tooltips** controls which task details are shown. Add additional fields or measures to the **Tooltips** well and toggle those fields as a group. The End Date well remains the task deadline and is shown as **Deadline** by default. Planned Internal Review Date is a separate well and is shown as **IR date**. Both tooltip labels are editable. Power BI's tooltip service supports report-page tooltips when the host and report page permit them.

## Notes / known v1 limitations

- Filters inside the visual filter the visual's own task display and KPI cards. They do not create report-level slicer selections. Power BI report/page slicers filter the DataView and therefore recalculate both the task display and measure cards.
- Clicking a task uses Power BI's selection manager for cross-highlighting where supported by the host and model.
- Timeline zoom presets, drag-to-resize, dependency editing and user-configurable marker shapes are planned follow-on features, not included in this first source build.
- To rebuild the visual from source, package it with the Microsoft Power BI Visuals Tools (`pbiviz package`). The prebuilt `.pbiviz` in the release can be imported directly.

## Project structure

```text
cia-project-gantt/
  assets/icon.png
  src/visual.ts
  style/visual.less
  capabilities.json
  pbiviz.json
  package.json
  tsconfig.json
```
