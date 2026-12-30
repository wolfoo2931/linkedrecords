---
name: linkedrecords
description: Build web apps with login, saved data, sharing, team permissions, and real-time collaboration without writing a backend. Uses LinkedRecords, an open source backend that a React or plain JavaScript frontend talks to directly. Use when the user wants a multi-user or collaborative app (todo lists, project management, shared documents, wikis, CRMs), needs sharing by email, organizations, teams, roles, guests, comments, or live updates, wants an alternative to Firebase or Supabase without security rules or row-level security policies, or when the code imports @linkedrecords/browser, @linkedrecords/react, or @linkedrecords/codemirror.
license: MIT
---

# LinkedRecords

LinkedRecords is a generic backend. The browser app reads and writes data
directly, and the server checks permissions. Do not write API routes, a database
schema, or a policy file. The app consists of a frontend only.

## Mental model

- A **record** holds content: a JSON document (key-value), a long text, or a file
  (blob). It has an ID and no table.
- A **fact** is a triple `[subject, predicate, object]`. Facts say what a record
  is (`[id, 'isA', 'Task']`), how it relates to others
  (`[id, 'belongsTo', projectId]`), and who has access
  (`[teamId, '$canRead', id]`).
- A new record is private to the user who created it, who is *accountable* for it.
  Others get access only through facts.
- Any record can be a **group**. Users become members with
  `[userId, '$isMemberOf', groupId]`, and the group can be given access to records.
- The frontend writes the permission facts, with the rights of the logged-in user.
  The server rejects facts that user may not create.

## References

Read the ones the task needs before writing code:

- `references/setup.md`: install, local server, login, production, errors
- `references/api.md`: SDK methods, React hooks, collaborative text editing
  (CodeMirror or textarea), files
- `references/queries.md`: query patterns, states, filtering
- `references/collaboration.md`: tested blueprints for shared documents,
  organizations, roles, guests, comments, and assignment. **Read this for anything
  with more than one user.**

## Workflow

1. **List the record types** and choose key-value, long text, or blob for each.
2. **Write down who may do what** as a table (role × record type). Turn each cell
   into a fact using the permission table below.
3. **Declare every term** at startup (see rule 1).
4. **Create related records in one blueprint** with `Record.createAll`.
5. **Render with `useKeyValueRecords`**, which updates live.
6. **Test with several accounts.** Log in as each role and check both what they can
   see and what they cannot do (see "Automated tests" in `references/setup.md`). A
   missing or excessive permission is not visible in the UI of the author.

## Quick start (React)

```tsx
import { useEffect, useState } from 'react';
import {
  LinkedRecordsProvider, useActorId, useKeyValueRecords, useLinkedRecords,
} from '@linkedrecords/react';

type Todo = { title: string; done: boolean };

function Todos() {
  const { lr } = useLinkedRecords();
  const todos = useKeyValueRecords<Todo>([['$it', 'isA', 'Todo']]);

  const add = (title: string) => lr.Record.createKeyValue(
    { title, done: false },
    [['$it', 'isA', 'Todo']],
  );

  const toggle = async (id: string, done: boolean) => {
    const record = await lr.Record.find(id);
    await (record as any)?.patch({ done });
  };

  const share = async (id: string, email: string) => {
    const userId = await lr.getUserIdByEmail(email);
    if (!userId) throw new Error('This person has to log in once first.');
    await lr.Fact.createAll([[userId, '$canAccess', id]]);
  };

  return (
    <ul>
      <button onClick={() => add('New todo')}>Add</button>
      {todos.map((todo) => (
        <li key={todo._id}>
          <input
            type="checkbox"
            checked={todo.done}
            onChange={(e) => toggle(todo._id!, e.target.checked)}
          />
          {todo.title}
          <button onClick={() => share(todo._id!, prompt('Email?') ?? '')}>Share</button>
        </li>
      ))}
    </ul>
  );
}

function Gate() {
  const { lr } = useLinkedRecords();
  const userId = useActorId(); // undefined until the user is logged in
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    // An empty result means that the request failed. Existing terms are returned too.
    lr.Fact.createAll([['Todo', '$isATermFor', 'Something that needs to be done']])
      .then((facts) => setStatus(facts.length > 0 ? 'ready' : 'failed'))
      .catch(() => setStatus('failed'));
  }, [lr, userId, attempt]);

  if (status === 'failed') {
    return <button onClick={() => setAttempt(attempt + 1)}>Could not connect. Retry</button>;
  }
  return status === 'ready' ? <Todos /> : <p>Loading…</p>;
}

export default function App() {
  return (
    <LinkedRecordsProvider serverUrl="http://localhost:6543">
      <Gate />
    </LinkedRecordsProvider>
  );
}
```

Without a `config`, the provider sends users who are not logged in to the login page
and returns them to `/callback`. The host has to serve the app at that path.

## Permissions

What a grant on a record allows. The subject is a user or a group. If it is a group,
its members, its hosts, and the user accountable for it get the permission.

| Fact | Read | Write | Use as subject | Use as object | Share |
|---|---|---|---|---|---|
| `[x, '$canRead', record]` | yes | | | | |
| `[x, '$canAccess', record]` | yes | yes | | yes | |
| `[x, '$canRefine', record]` | | | yes | | |
| `[x, '$canReferTo', record]` | | | | yes | |
| `[user, '$isMemberOf', record]` | yes | yes | yes | yes | |
| `[x, '$isHostOf', record]` | yes | yes | yes | yes | yes |
| `[x, '$isAccountableFor', record]` | yes | yes | yes | yes | yes |

- "Share" means creating any of these facts for the record, and adding members to it
  if it is a group.
- "Use as subject" and "use as object" apply to facts with your own predicates.
  `[taskId, 'stateIs', doneId]` needs the subject permission on the task and the
  object permission on `doneId`. Terms can always be used as an object.
- To give a group access, the user must also be a member or host of that group,
  accountable for it, or have `$canRefine` on it.
- `$canRefine` and `$canReferTo` do not include reading.

**Containers.** With `[record, '$isMemberOf', container]`, everyone who has a
permission on the container has the same permission on the record. Use this instead
of granting access to each record. It works for one level only: records in a
container that is itself in another container are not covered.

**The server must be 0.5.1 or newer.** Images from before 26 December 2026 do not
enforce this table: anyone who adds a record to a container can edit everything in it,
and members of a group can extend their own access and invite others. Docker keeps using
an old `latest` image until it is pulled again. Updating the server does not remove
access that users gave themselves before (see "Upgrading from an older server" in
`references/setup.md`).

## Rules

These cause most of the bugs. The server enforces them or behaves this way today.

1. **Declare terms before using them.** The object of a fact must be a record ID, the
   current user's own ID, or a declared term. Free text is rejected:
   `[id, 'genre', 'Science Fiction']` fails. Put such values into the JSON. A term
   has only letters and at most 32 characters (`InProgress`, not `in-progress`).
   Declaring a term again has no effect, so do it on every start.
2. **Do not put other users' IDs into your own predicates.** `[taskId, 'assignedTo',
   bobId]` is rejected unless Bob writes it. See "Assigning work to people" in
   `references/collaboration.md`.
3. **Every blueprint fact needs `$it`** as its subject or object. A fact such as
   `['{{team}}', '$canRead', '{{doc}}']` is dropped without an error. Write it in the
   entry of `team` or `doc` with `$it`.
4. **Every blueprint entry needs a `value`** that is not empty: `{}` works, but
   `value: ''` for a long text fails. Use `'\n'`, or `createLongText('')`.
5. **Use objects keyed by ID instead of arrays** for lists that several people edit.
   Arrays are overwritten as a whole. Use `patch({ 'items.abc.done': true })`.
6. **Use `patch`, not `set`, for key-value records.** `set` can overwrite what others
   changed, and it leaves `null` entries when an array gets shorter.
7. **Related records are private too.** A comment that `belongsTo` a shared document
   is visible to its author only, until a fact shares it. Use a container.
8. **Put users into teams, not into the organization record.** If an organization is
   accountable for records, its direct members get full control over all of them,
   including sharing.
9. **When you make an organization accountable, grant access in the same call.** The
   creator loses the access that came with being accountable.
10. **Never trust the content of a group record for roles.** Members can edit it.
    Derive roles from `$isMemberOf` facts.
11. **Filter records that matter by accountability**, for example
    `[orgId, '$isAccountableFor', '$it']`. Any user can create a record, classify it
    as `ArchivedState`, and share it with your users.
12. **There is no delete method.** Mark records with a state fact such as
    `[id, 'stateIs', 'Deleted']` and filter with `$latest` and `$not`. Tell the user
    that the content stays on the server.
13. **Deleting facts and removing members works** with `Fact.deleteAll`. It needs the
    same permission as creating them, so members cannot leave a group themselves.

## What it cannot do

Tell the user early if the app needs one of these:

- Server-side secrets, payments, emails, or scheduled jobs: these need a small
  separate service.
- Deny rules ("interns may never do X"). A user has the sum of all their grants.
- Server-side validation of JSON content. Handle unexpected values in the UI.
- Pagination, sorting, full-text search, or joins. Queries return every match.
- Working offline.
- Access without login, such as public pages.
