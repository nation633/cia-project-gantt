# CIA Project Gantt v1.0

A Power BI custom visual source project for the CIA Sales Request delivery overview.


## Packaged visual

A prebuilt `.pbiviz` for Power BI Desktop is attached to the [v1.0.0.0 release](https://github.com/nation633/cia-project-gantt/releases/tag/v1.0.0.0) and also kept in `packages/`. Import it with **Visualizations > ... > Import a visual from a file**.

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

**Important:** This visual's first release accepts date columns in the Start Date and End Date roles. If your existing `Start Date` and `Task END` are DAX measures rather than columns, bind the underlying date columns (`Date Received` and `Business Deadline`) instead. The optional fields can be left empty.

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
