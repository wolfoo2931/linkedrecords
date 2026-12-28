# SDK reference

`lr` is the client: `useLinkedRecords().lr` in React, or `new LinkedRecords(...)`.

## Create

```ts
const kv = await lr.Record.createKeyValue({ title: 'Plan' }, [['$it', 'isA', 'Doc']]);
const text = await lr.Record.createLongText('', [['$it', 'isA', 'DocBody']]);

const { list, item } = await lr.Record.createAll({
  list: { value: { name: 'Shopping' }, facts: [['$it', 'isA', 'List']] },
  item: {
    type: 'KeyValueAttribute', // default. Or 'LongTextAttribute'
    value: { text: 'Milk' },
    facts: [['$it', 'isA', 'Item'], ['$it', 'belongsTo', '{{list}}']],
  },
});
```

If one fact is not allowed, `createAll` saves nothing. Other queries can see the
records a few milliseconds before all facts are there, so load related records with
live queries and not once. `{{name}}` refers to another entry. The type
names contain "Attribute", the former name for records. Files cannot be created in a
blueprint.

## Read and change

```ts
const record = await lr.Record.find(id); // throws if the user has no access
const value = await record.getValue();

await record.patch({ title: 'New', 'owner.name': 'Ana', draft: null });
```

- Keys in `patch` are paths. `null` removes a field. An object replaces the whole
  object at that path, so use a longer path to change one field in it.
- `patch`, `set`, and `Fact.createAll` throw when the server rejects the change (403).
- Do not use dots in keys of your data. They are read as paths.
- TypeScript: `find` returns a general type. Import `KeyValueRecord` or
  `LongTextRecord` from `@linkedrecords/browser` and cast.
- Changes are sent over a WebSocket. After `await record.patch(...)`, the handle has
  the new value, but the server may need a moment. Do not reload the record to check.
- `find` returns the same handle for the same ID. It stays up to date, so
  `getValue()` returns the current content.

```ts
const unsubscribe = await record.subscribe(async () => {
  render(await record.getValue());
});
```

Call the returned function to clean up. Do not call `record.unload()`: the cached
handle stops receiving changes, and the next `find` returns that same handle.

## Users

| Method | Returns |
|---|---|
| `lr.ensureUserIdIsKnown()` | own user ID |
| `lr.getCurrentUserEmail()` | own email |
| `lr.getUserIdByEmail(email)` | ID, or `undefined` if the person never logged in |
| `lr.getMembersOf(groupId)` | `[{ id, username }]`, where `username` is the email |
| `lr.getQuota(id?)` | used and available storage |

`getMembersOf` works only for hosts of the group and whoever is accountable for it,
and throws for others. It lists users, including the accountable one, but not groups.
To show or hide a member list, use `try`/`catch`. `lr.isAuthorizedToSeeMemberOf`
currently returns `true` for everyone.

There is no method that returns the email for a user ID. Store the names to display
yourself. See the person records in `collaboration.md`.

## React hooks (`@linkedrecords/react` 0.7)

| Hook | Returns |
|---|---|
| `useLinkedRecords()` | `{ lr }` |
| `useKeyValueRecords<T>(query)` | live array of `T & { _id, _createdAt }` |
| `useKeyValueRecordsWithStatus<T>(query)` | `{ records, isLoading }` |
| `useFacts(query)` | `{ facts, reload }`. Not live: call `reload()` after changes |
| `useActorId()` | own user ID, `undefined` until known |
| `useUserInfo()` | `{ email }` or `null` |

- The query is an array of clauses. The hooks return plain objects. To change one, get
  a handle with `lr.Record.find(item._id)`.
- Hooks cannot be called conditionally. If an ID is not known yet, render the
  component that needs it later.
- Use `useKeyValueRecordsWithStatus` to tell "loading" from "empty".
- Declare terms before rendering components that create records.

## Collaborative text

`set` on a long text sends only the difference, and the server merges changes that
people make at the same time.

```tsx
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { LongTextRecord } from '@linkedrecords/browser';
import { useLinkedRecords } from '@linkedrecords/react';

// Where the cursor belongs after someone else changed the text
function moveCursor(before: string, after: string, position: number) {
  let start = 0;
  while (start < position && before[start] === after[start]) start += 1;
  return start === position ? position : Math.max(start, position + after.length - before.length);
}

export function useLongText(id: string) {
  const { lr } = useLinkedRecords();
  const [record, setRecord] = useState<LongTextRecord>();
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      const found = await lr.Record.find(id) as LongTextRecord | undefined;
      if (!found || cancelled) return;
      const update = async () => {
        const value = await found.getValue() ?? '';
        const el = ref.current;
        if (cancelled) return;
        const selection = el && el === document.activeElement && el.value !== value
          ? [
            moveCursor(el.value, value, el.selectionStart),
            moveCursor(el.value, value, el.selectionEnd),
          ] as const
          : undefined;
        // Without flushSync, the user can type into the old text before React shows the
        // new one, and `set` would then undo the change of the other person.
        flushSync(() => setText(value));
        if (selection) el!.setSelectionRange(...selection);
      };
      const stop = await found.subscribe(update);
      if (cancelled) { stop(); return; }
      unsubscribe = stop;
      setRecord(found);
      await update();
    })();

    return () => { cancelled = true; unsubscribe?.(); };
  }, [lr, id]);

  const change = (value: string) => { setText(value); record?.set(value); };

  return { ref, text, change, isLoading: !record };
}

// <textarea ref={ref} value={text} disabled={isLoading}
//   onChange={(e) => change(e.target.value)} />
```

For a rich text editor, store its serialized text (for example Markdown) in the long
text. Merging happens per character, so formats such as HTML or JSON can break when
two people edit the same place.

Users with `$canRead` only must get a read-only field. The server rejects their
changes, but the local handle would show them until the page is reloaded.

## Files

```ts
const file = await lr.Record.createBlob(input.files[0]);
// createBlob ignores its facts argument, so add the facts afterwards.
await lr.Fact.createAll([
  [file.id, 'isA', 'Attachment'],
  [file.id, '$isMemberOf', containerId],
]);

// The content is a data URL, wrapped in a Blob. `true` skips the cached handle.
const record = await lr.Record.find(file.id, true);
const dataUrl = await (await record.getValue()).text();
// <img src={dataUrl} />
```

- Handles from `findAll` or `createBlob` do not have the content yet. Always load a
  file with `find(id, true)`.
- To get a real `Blob`: `await (await fetch(dataUrl)).blob()`.
- Files have no live hook. To show attachments live, create a key-value record with
  `{ fileId, name, size }` in the same container, query it with `useKeyValueRecords`,
  and load each file by its `fileId`.
- If adding the facts fails, the file stays private and unreferenced. Try again.
