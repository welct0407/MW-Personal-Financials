# Database

No migrations yet. `V1` arrives with batch B1 and needs the owner's go-ahead for the version-one tables.

Databases: `personal_financials_dev` and `personal_financials_prod`, on the loan app's existing PostgreSQL server (not yet created). Flyway keeps its own history here, starting at V1.

The MW Credit App's migration rules apply: migrations are immutable and increasing, run only by a guarded runner with the exact tested commit, and never use `clean`, `repair`, checksum edits or automatic baselining. Table design is in [../docs/Solution_Design.md](../docs/Solution_Design.md#tables).
