# CIA Project Gantt v1.0

A Power BI custom visual source project for the CIA Sales Request delivery overview.


## Packaged visual

A prebuilt `.pbiviz` for Power BI Desktop is attached to the [v1.0.1.0 release](https://github.com/nation633/cia-project-gantt/releases/tag/v1.0.1.0) and also kept in `packages/`. Import it with **Visualizations > ... > Import a visual from a file**.

## Field wells (v1.0.1.0)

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

- **1.0.1.0**: fixed the field wells so columns and DAX measures can be added (roles were `Grouping` only, with text-only type restrictions). Dates are parsed from dates, text, numbers and measures. The 7 lint errors (`innerHTML`) are gone. Added `test/` local harness.
- **1.0.0.0**: first release.

## Local test harness

After `pbiviz package`, run `PUPPETEER=<path to puppeteer-core> node test/run-harness.mjs` to render the bundle with column-based and measure-based table data views in headless Chrome.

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

**Note:** From 1.0.1.0 the Start Date and End Date wells accept either date columns or DAX measures that return dates. The optional fields can be left empty.

## Notes / known v1 limitations

- Filters inside the visual filter the visual's own task display. They do not create report-level slicer selections. Use Power BI slicers as well when you need the whole page to filter.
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
