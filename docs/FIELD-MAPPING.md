# CIA Sales Request field mapping

Use the existing single-table model. No dimension tables are required for v1.

Required:
- Task / Project Name -> `Project Name`
- Start Date -> `Date Received`
- End Date -> `Business Deadline`

Optional:
- Status -> `Status_1`
- Category -> `Team`
- Owner -> `Analyst Name`
- Requestor -> `Requestor`
- Planned Internal Review Date -> `Internal Review Date`
- Actual Internal Review Completion -> `internal Review`
- Actual Task Completion Date -> `Date Completed`
- Internal Review Identifier -> `projectname`
- Priority -> `Priority Level`

Do not bind `% Completed`; it is known to be unreliable. The visual computes elapsed scheduled time from the start date, end date and current date.
