# Collaboration patterns

## Contents
- Choose a pattern
- Shared document: editors, viewers, comments
- Organization with roles
- Projects inside an organization
- Guests
- Comments
- Assigning work to people
- Inviting and removing people
- Finding the user's organization and role
- Who is online
- Changing the structure later
- Checklist

The blocks marked `// file:` are complete modules. `Client` is the LinkedRecords
client. Adapt the names, but keep the direction of the facts: it decides who gets
access.

## Choose a pattern

| Need | Pattern |
|---|---|
| Share one thing with a few people | `[userId, '$canRead', id]` or `$canAccess` |
| Share a document with its text, comments, and files | Shared document |
| Companies or teams with roles | Organization |
| Outsiders who may see one project | Guests |

As soon as sharing covers more than one record, share with a group and not with
users. Adding a person is then one fact, and so is removing them.

## Shared document: editors, viewers, comments

The author is accountable for everything and is the only one who can invite. For
editors who may invite too, add `['$it', '$isHostOf', '{{viewers}}']` to `editors`.

```ts
// file: document.ts
import type Client from '@linkedrecords/browser';

export const declareDocumentTerms = (lr: Client) => lr.Fact.createAll([
  ['Document', '$isATermFor', 'A document that people write together'],
  ['DocumentBody', '$isATermFor', 'The text of a document'],
  ['EditorGroup', '$isATermFor', 'People who may edit a document'],
  ['ViewerGroup', '$isATermFor', 'People who may read a document'],
  ['CommentThread', '$isATermFor', 'The comments on something'],
  ['Comment', '$isATermFor', 'A remark by one person'],
]);

export const createDocument = (lr: Client, title: string) => lr.Record.createAll({
  doc: { value: { title }, facts: [['$it', 'isA', 'Document']] },
  body: {
    type: 'LongTextAttribute',
    value: '\n', // must not be empty in a blueprint
    facts: [['$it', 'isA', 'DocumentBody'], ['$it', 'belongsTo', '{{doc}}']],
  },
  thread: {
    value: {},
    facts: [['$it', 'isA', 'CommentThread'], ['$it', 'belongsTo', '{{doc}}']],
  },
  editors: {
    value: {},
    facts: [
      ['$it', 'isA', 'EditorGroup'],
      ['$it', 'belongsTo', '{{doc}}'],
      ['$it', '$canAccess', '{{doc}}'],
      ['$it', '$canAccess', '{{body}}'],
      ['$it', '$canRead', '{{thread}}'],
      ['$it', '$canReferTo', '{{thread}}'], // may add comments
    ],
  },
  viewers: {
    value: {},
    facts: [
      ['$it', 'isA', 'ViewerGroup'],
      ['$it', 'belongsTo', '{{doc}}'],
      ['$it', '$canRead', '{{doc}}'],
      ['$it', '$canRead', '{{body}}'],
      ['$it', '$canRead', '{{thread}}'], // may read comments, not add them
    ],
  },
});

export const loadDocument = async (lr: Client, docId: string) => {
  const part = (type: string): [string, string, string][] => [
    ['$it', 'isA', type],
    ['$it', 'belongsTo', docId],
  ];
  const found = await lr.Record.findAll({
    doc: docId,
    body: part('DocumentBody'),
    thread: part('CommentThread'),
    editors: part('EditorGroup'),   // empty for people who are not editors
    viewers: part('ViewerGroup'),
  });
  return {
    doc: found.doc,
    body: found.body[0],
    thread: found.thread[0],
    editors: found.editors[0],
    viewers: found.viewers[0],
  };
};
```

To invite someone: `[userId, '$isMemberOf', editors.id]`.

## Organization with roles

Each role is a group. The records of the organization are in containers, and the
groups get their permissions on the containers.

```ts
// file: organization.ts
import type Client from '@linkedrecords/browser';

export const declareOrganizationTerms = (lr: Client) => lr.Fact.createAll([
  ['Organization', '$isATermFor', 'A company that uses this app'],
  ['AdminTeam', '$isATermFor', 'People who manage an organization'],
  ['MemberTeam', '$isATermFor', 'People who work in an organization'],
  ['ProjectCollection', '$isATermFor', 'All projects of an organization'],
  ['ArchivedState', '$isATermFor', 'Marks something as archived'],
  ['PersonDirectory', '$isATermFor', 'The people of an organization'],
  ['Person', '$isATermFor', 'The profile of a user in an organization'],
]);

export const createOrganization = async (lr: Client, name: string) => {
  const me = await lr.ensureUserIdIsKnown() as string;

  return lr.Record.createAll({
    org: { value: { name }, facts: [['$it', 'isA', 'Organization']] },
    projects: {
      value: {},
      facts: [
        ['$it', 'isA', 'ProjectCollection'],
        ['{{org}}', '$isAccountableFor', '$it'],
      ],
    },
    people: {
      value: {},
      facts: [
        ['$it', 'isA', 'PersonDirectory'],
        ['{{org}}', '$isAccountableFor', '$it'],
      ],
    },
    // A record and not a term, so that only admins can use it.
    archivedState: {
      value: {},
      facts: [
        ['$it', 'isA', 'ArchivedState'],
        ['{{org}}', '$isAccountableFor', '$it'],
      ],
    },
    adminTeam: {
      value: {},
      facts: [
        ['$it', 'isA', 'AdminTeam'],
        ['{{org}}', '$isAccountableFor', '$it'],
        [me, '$isMemberOf', '$it'],
        ['$it', '$isHostOf', '$it'],             // may add and remove admins
        ['$it', '$isHostOf', '{{memberTeam}}'],  // may add and remove members
        ['$it', '$isHostOf', '{{projects}}'],    // full control over all projects
        ['$it', '$isHostOf', '{{people}}'],
        ['$it', '$canAccess', '{{org}}'],        // may rename the organization
        ['$it', '$canRefine', '{{org}}'],        // may make the org accountable
        ['$it', '$isHostOf', '{{archivedState}}'], // may archive, and let guests see it
      ],
    },
    memberTeam: {
      value: {},
      facts: [
        ['$it', 'isA', 'MemberTeam'],
        ['{{org}}', '$isAccountableFor', '$it'],
        [me, '$isMemberOf', '$it'],
        ['$it', '$canRead', '{{org}}'],
        ['$it', '$canRefine', '{{org}}'],        // may make the org accountable
        ['$it', '$canAccess', '{{projects}}'],   // may read, edit, and add projects
        ['$it', '$canRead', '{{people}}'],
        ['$it', '$canReferTo', '{{people}}'],
        ['$it', '$canRead', '{{archivedState}}'], // needed to filter by it
      ],
    },
  });
};
```

- `[me, '$isMemberOf', '$it']` makes the creator visible as an admin. The creator has
  access anyway, because they are accountable for `org`. Removing them from the teams
  changes nothing, so do not offer it in the UI.
- Create a person record for the creator too (see "Assigning work to people").
- `$isAccountableFor` cannot be given to another user, only to a group. The creator
  therefore keeps full control over the organization.
- `$canRefine` on `org` also lets members attach their own facts to it. Do not derive
  permissions or important settings from custom facts about `org`.
- **Add admins to both teams.** Records that members create inside a project are
  shared with `memberTeam`, because members cannot grant anything to `adminTeam`.

## Projects inside an organization

```ts
// file: project.ts
import type Client from '@linkedrecords/browser';

type Ids = { org: string; projects: string; memberTeam: string };

export const declareProjectTerms = (lr: Client) => lr.Fact.createAll([
  ['Project', '$isATermFor', 'A piece of work with a goal'],
  ['TaskCollection', '$isATermFor', 'The tasks of a project'],
  ['Task', '$isATermFor', 'Something that has to be done'],
  ['CommentThread', '$isATermFor', 'The comments on something'],
  ['Comment', '$isATermFor', 'A remark by one person'],
  ['GuestGroup', '$isATermFor', 'Outsiders who may see a project'],
]);

export const createProject = (lr: Client, ids: Ids, name: string) => {
  // Being in `projects` makes admins hosts of these records. Each of them has to be
  // added, because containers work for one level only.
  const inOrg: [string, string, string][] = [
    ['$it', '$isMemberOf', ids.projects],
    [ids.org, '$isAccountableFor', '$it'],
  ];

  return lr.Record.createAll({
    project: { value: { name }, facts: [['$it', 'isA', 'Project'], ...inOrg] },
    tasks: {
      value: {},
      facts: [
        ['$it', 'isA', 'TaskCollection'],
        ['$it', 'belongsTo', '{{project}}'],
        ...inOrg,
        // For the tasks in it, which are one level below `projects`
        [ids.memberTeam, '$canAccess', '$it'],
        [ids.memberTeam, '$canRefine', '$it'], // may set the state of tasks
      ],
    },
    thread: {
      value: {},
      facts: [
        ['$it', 'isA', 'CommentThread'],
        ['$it', 'belongsTo', '{{project}}'],
        ...inOrg,
        [ids.memberTeam, '$canRead', '$it'],
        [ids.memberTeam, '$canReferTo', '$it'],
      ],
    },
    guests: {
      value: {},
      facts: [
        ['$it', 'isA', 'GuestGroup'],
        ['$it', 'belongsTo', '{{project}}'],
        ...inOrg,
        ['$it', '$canRead', '{{project}}'],
        ['$it', '$canRead', '{{tasks}}'],
        ['$it', '$canRead', '{{thread}}'],
        ['$it', '$canReferTo', '{{thread}}'], // may comment
      ],
    },
  });
};

export const createTask = (lr: Client, orgId: string, tasksId: string, title: string) => (
  lr.Record.createKeyValue({ title }, [
    ['$it', 'isA', 'Task'],
    ['$it', '$isMemberOf', tasksId],
    [orgId, '$isAccountableFor', '$it'],
  ])
);

export const activeProjects = (projectsId: string, archivedStateId: string):
[string, string, string][] => [
  ['$it', 'isA', 'Project'],
  ['$it', '$isMemberOf', projectsId],
  ['$it', '$latest(stateIs)', `$not(${archivedStateId})`],
];
```

**Archiving only hides a project.** Everyone who had access can still read it, also when
the app filters it out. To end the access of guests, delete their memberships in the
`guests` group.

An admin archives a project with `[projectId, 'stateIs', archivedStateId]`. For
members the server rejects this fact, because they have no `$canReferTo` on the
archived state. Hide the button for them.

For projects that only some members may see, do not add them to `projects`. Create a
group per project with its own grants, as in "Shared document", and add
`[adminTeamId, '$isHostOf', '$it']` if an admin creates it.

## Guests

An admin adds a guest with `[userId, '$isMemberOf', guests.id]`. The guest sees this
project, its tasks, and its comments. They do not see the organization, other
projects, or the member list. The guest view therefore must not depend on loading
`org`. Query the guest's projects through the group:

```ts
const { groups } = await lr.Record.findAll({
  groups: [['$it', 'isA', 'GuestGroup'], [myUserId, '$isMemberOf', '$it']],
});
const projectQueries = groups.map((group) => [
  ['$it', 'isA', 'Project'],
  [group.id, '$canRead', '$it'],
]);
```

Guests cannot read `archivedState`, so a `$not(...)` filter would show them archived
projects as active. If the app should hide these, the admin also creates
`[guests.id, '$canRead', archivedStateId]` when inviting. The guest's client looks up
the state for each group, because a guest can belong to several organizations:
`[['$it', 'isA', 'ArchivedState'], [group.id, '$canRead', '$it']]`.

## Comments

```ts
await lr.Record.createKeyValue(
  { text, authorName, authorId: myUserId },
  [['$it', 'isA', 'Comment'], ['$it', '$isMemberOf', threadId]],
);

const comments = useKeyValueRecords([
  ['$it', 'isA', 'Comment'],
  ['$it', '$isMemberOf', threadId],
]);
```

`$canRead` with `$canReferTo` on the thread means: read everything, add your own, and
edit only your own. `$canAccess` would allow people to edit the comments of others.

**Hosts of the thread can edit all comments in it**, and so can whoever is accountable
for the thread. In the organization above, these are its creator and any admin who
makes themselves a host of the thread. Treat them as moderators, and tell the user. If
nobody else may be able to edit a comment, do not put it into a container:

```ts
await lr.Record.createKeyValue({ text }, [
  ['$it', 'isA', 'Comment'],
  ['$it', 'belongsTo', threadId],
  [memberTeamId, '$canRead', '$it'],
]);
```

Query these with `['$it', 'belongsTo', threadId]`. Every group that should read them
needs its own fact, and the author has to be a member of that group or have
`$canRefine` on it. Guests are not in `memberTeam`, so this variant needs more grants
if guests take part.

The author stays accountable for the comment and can edit it even after losing access
to the project. `authorId` is written by the author's
client and can be forged, and other users cannot query who is accountable for the
comment. Do not base anything important on it.

Sort by `_createdAt` in the client.

## Assigning work to people

`[taskId, 'assignedTo', userId]` is rejected for other users. Use one *person* record
per user in the `people` container and refer to it:

```ts
// An admin does this when inviting someone
await lr.Record.createKeyValue(
  { userId, name, email },
  [
    ['$it', 'isA', 'Person'],
    ['$it', '$isMemberOf', peopleId],
    [orgId, '$isAccountableFor', '$it'],
  ],
);

// Needs $canRefine on the task, which members have through `tasks`
await lr.Fact.createAll([[taskId, 'assignedTo', personId]]);

const assignedToPerson = [
  ['$it', 'isA', 'Task'],
  ['$it', '$latest(assignedTo)', personId],
];
```

Person records also provide the names for the UI, because regular members cannot
call `getMembersOf`. If you only display the assignee and never query by it, a
`personId` in the JSON of the task is enough.

Being assigned does not give access to the task.

Members have no `$canRefine` on projects, so they cannot assign them this way, and
granting it would let them undo the archived state. Use a `personId` in the JSON there
and filter in the client.

## Inviting and removing people

```ts
import type Client from '@linkedrecords/browser';

export async function invite(lr: Client, email: string, teamId: string) {
  const userId = await lr.getUserIdByEmail(email);
  // LinkedRecords sends no emails. If the person has never logged in, show a link to
  // the app and ask the user to try again after the first login.
  if (!userId) return 'unknown-user';

  const facts = await lr.Fact.createAll([[userId, '$isMemberOf', teamId]]);
  return facts.length > 0 ? 'invited' : 'failed';
}

export const removeFromTeam = (lr: Client, userId: string, teamId: string) => (
  lr.Fact.deleteAll([[userId, '$isMemberOf', teamId]])
);
```

- Only hosts of the group and whoever is accountable for it can do this.
- `deleteAll` does not report a lost connection. Load the members again before showing
  that someone was removed.
- **Personal grants stay.** Removing someone from a team does not remove facts such as
  `[userId, '$canRead', id]` or `[userId, '$isHostOf', id]`, or a membership in another
  group. Avoid personal grants inside organizations, and remove a person from all
  groups, including both teams of an admin.
- A person keeps records they are accountable for. Make the organization accountable
  when the record is created, because nobody else can transfer it later.
- Prevent the last admin from being removed in the UI. The server does not.

## Finding the user's organization and role

`[['$it', 'isA', 'Organization']]` returns the organizations the user can read. Let the
user choose if there are several.

Use `useKeyValueRecords` or `subscribeToQuery` for the queries below in the app. A
single `findAll` right after creating an organization can miss a team, and it does not
notice when a role changes.

```ts
const { memberships, adminOf } = await lr.Record.findAll({
  memberships: [['$it', 'isA', 'MemberTeam'], [myUserId, '$isMemberOf', '$it']],
  adminOf: [
    ['$it', 'isA', 'AdminTeam'],
    [myUserId, '$isMemberOf', '$it'],
    [orgId, '$isAccountableFor', '$it'],
  ],
});
const isAdmin = adminOf.length > 0;
```

Load the structure with accountability filters, so that records shared by outsiders
are not mistaken for yours:

```ts
const { projects, archivedState } = await lr.Record.findAll({
  projects: [['$it', 'isA', 'ProjectCollection'], [orgId, '$isAccountableFor', '$it']],
  archivedState: [['$it', 'isA', 'ArchivedState'], [orgId, '$isAccountableFor', '$it']],
});
```

`isAdmin` decides only what the UI shows. The server enforces the permissions.

## Who is online

There is no built-in presence. Use one key-value record that everyone in the group
has `$canAccess` to, and let each client write its own key every 20 to 30 seconds:

```ts
await presence.patch({ [`users.${myUserId}`]: { name, seenAt: Date.now() } });
```

Show people whose `seenAt` is less than a minute old. Do not write on every keystroke
or mouse move.

## Changing the structure later

Facts are data. A new version of the app does not change existing organizations. When
a new version needs another group or grant, check for it when the organization is
opened, and add it if it is missing. The logged-in user needs the rights for it: with
the blueprint above, any admin can create a new team and give it access to
`projects`. Records that grant access wrongly have to be corrected the same way,
because fixing the code does not remove the facts.

## Checklist

Test with separate accounts (owner, admin who is not the creator, member, guest,
outsider):

- [ ] The outsider finds nothing, also when they know an ID.
- [ ] A guest sees one project and no others.
- [ ] A member cannot invite, archive, or make themselves an admin.
- [ ] An admin who did not create the organization can invite and archive.
- [ ] A comment by one person appears for the others without a reload.
- [ ] Two people type in the same text at the same time, and no letters are lost.
- [ ] A removed member loses access after a reload.
