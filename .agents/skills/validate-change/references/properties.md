# Generic properties

This file is project-customizable: add, remove, or reword properties. An edited copy is kept by `update --apply`.

A property is behavior that holds for a kind of feature whatever the PR says, so it can be an expectation (`source: property`) when no human wrote one down.
Add a property as a K only when the change has that kind of feature; write it for the concrete feature ("Applying a saved view restores status, priority, tag and search"), not in the abstract.
A property that the human contradicts at the gate is dropped. One that no case can reach goes in `Not covered`.

| Kind of feature | Property |
| --- | --- |
| Save then restore (saved views, drafts, presets, preferences) | Restoring gives back every saved field, and only those: each saved key round-trips, and state from before the restore does not leak in. |
| List with filters, search, sort, pagination | Changing a filter, search or sort returns to the first page. The URL and the visible controls agree after every change, including after a reload and Back. |
| New stored entity (table, collection, file kind) | Every existing operation over all data includes it: reset, seed, export, import, backup, delete cascade, account deletion. |
| Schema change (new column, table, index, constraint, renamed field) | Data created by the base commit keeps working on head: start head on a database the base build created and populated, then read and write through the changed routes. A fresh database alone does not prove this. |
| Create, update, delete | Created items appear in every list and count that should show them; deleted ones disappear from all of them; an update shows after a reload. |
| Ownership and roles | Another user, or a lower role, cannot read, change or delete it, through the UI or by calling the API with its ID. |
| Archive, soft delete, hide | Hidden items leave every list, search, count and dashboard that does not opt in to them, and come back when restored. |
| Forms and input | Empty, too long, duplicate and invalid values are refused with a message; a refused submit changes nothing stored. |
| Counts and aggregates | Every count equals the number of items the matching list shows with the same filters. |
| Async and concurrency | Double submit creates one item; a slow response that arrives after a newer one does not overwrite it. |
| Configuration and flags | With the flag off (or the variable unset) the old behavior is unchanged. |
