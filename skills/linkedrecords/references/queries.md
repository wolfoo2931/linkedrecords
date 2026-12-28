# Queries

Queries return only what the logged-in user may read. Do not add access checks to
them.

```ts
const { tasks, project } = await lr.Record.findAll({
  tasks: [                                   // all clauses have to match
    ['$it', 'isA', 'Task'],
    ['$it', 'belongsTo', projectId],
  ],
  project: projectId,                        // a single record, or undefined
});
```

`$it` is the record you are looking for. `findAll` returns record handles, so call
`await task.getValue()` for the content.

| Clause | Matches |
|---|---|
| `['$it', 'isA', 'Task']` | records of a type |
| `['$it', 'belongsTo', id]` | records related to another record |
| `['$it', '$isMemberOf', id]` | records in a container |
| `[userId, '$isMemberOf', '$it']` | groups a user is a member of |
| `[groupId, '$canRead', '$it']` | records shared directly with a group, not those in a container |
| `[orgId, '$isAccountableFor', '$it']` | records an organization is accountable for |
| `['$it', '$hasDataType', 'LongTextAttribute']` | by kind: `KeyValueAttribute`, `LongTextAttribute`, `BlobAttribute` |
| `['$it', '$latest(stateIs)', id]` | the newest `stateIs` fact has this value |
| `['$it', '$latest(stateIs)', '$not(' + id + ')']` | it has another value or there is none |
| `['$it', 'partOf*', id]` | follows `partOf*` facts over several levels |

- **Never use a `$latest(...)` clause alone.** Without another clause that has a plain
  predicate, the filter is ignored and every record is returned. Add
  `['$it', 'isA', ...]`.
- `$latest` works with your own predicates, not with those that start with `$`.
- For `partOf*`, the facts have to be written with the star too.
- There is no OR within a group of clauses. Use several groups and merge them.
- The JSON content cannot be queried. Whatever you want to filter by on the server
  has to be a fact. Sort, and filter by text or date, in the client.

## States

Add a new fact for each change instead of deleting the old one. This keeps the
history:

```ts
// At startup, together with the other terms
await lr.Fact.createAll([
  ['Open', '$isATermFor', 'Still has to be done'],
  ['Done', '$isATermFor', 'Is finished'],
]);

await lr.Fact.createAll([[taskId, 'stateIs', 'Done']]);
await lr.Fact.createAll([[taskId, 'stateIs', 'Open']]); // reopened

const open = [
  ['$it', 'isA', 'Task'],
  ['$it', '$latest(stateIs)', '$not(Done)'], // includes tasks without a state
];
```

With a term as the state, everyone with the subject permission on the task can set
it. If only some people may set it, for example only admins may archive, use a record
as the state and grant `$canReferTo` on it. Everyone who filters by the state needs
`$canRead` on that record. Without it, `$not(...)` also returns the records that have the
state. See `archivedState` in `collaboration.md`.

This only protects setting the state. Everyone with the subject permission on the
record can add a newer `stateIs` fact with another value and so undo it. Do not give
`$canRefine` on records whose state only admins may change.

A plain status that needs no permission and no server-side filter can be a JSON
field.

## Live results

`useKeyValueRecords(query)` reloads when matching facts change and when the content
of a matching record changes. Outside React:

```ts
const unsubscribe = await lr.Record.subscribeToQuery({ tasks: open }, ({ tasks }) => {
  // called at the start and whenever the set of records might have changed,
  // sometimes without a difference. Not called when only the content changes.
});
```

For content changes, call `record.subscribe(...)` on each record.

## Facts

```ts
const facts = await lr.Fact.findAll({
  subject: [taskId],             // optional
  predicate: ['stateIs'],        // optional
  object: [['isA', 'State']],    // optional: IDs or [predicate, object] patterns
});
// each fact has .subject, .predicate, .object
```

Creating the same fact twice stores it twice. Check first if you count facts.
