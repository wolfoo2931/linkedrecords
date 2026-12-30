# Setup

## Contents
- Local server
- Install the packages
- Login
- Production
- Upgrading from an older server
- Errors

## Local server

Needs Docker. Starts the server, PostgreSQL, and a login page with test accounts
(alice@example.com, bob@example.com, charlie@example.com, or any email):

```bash
curl -fsSLO https://raw.githubusercontent.com/wolfoo2931/linkedrecords/main/docker-compose.yml
docker compose pull   # Docker does not update an existing `latest` image by itself
docker compose up -d
curl http://localhost:6543/oidc/discovery   # answers when the server is ready
```

It uses the ports 6543 and 5432. If 5432 is taken, remove the `ports` entry of
`postgres`, which the server does not need. The mock login is for development only.

**Do not use server images from before 26 December 2026.** They let users extend their
own permissions. To see when the image of the running server was built:

```bash
docker inspect "$(docker compose ps -q linkedrecords)" \
  --format '{{index .Config.Labels "org.opencontainers.image.created"}}'
```

For a fixed version, use the tag `0.5.1` instead of `latest` in `docker-compose.yml`.

**Automated tests:** the login page has a field for any email address. Use one browser
context per user, type into `input[name=custom_email]`, press Enter, and wait for the
app. To check that the server rejects something, and not only the UI, expose the client
in development and call it from the page:

```ts
if (import.meta.env.DEV) (window as any).lr = lr; // Vite
```

In the browser console, wrap the calls in an async function. Safari does not accept
`const x = await ...` at the top level of its console.

```js
(async () => {
  const { documents } = await lr.Record.findAll({ documents: [['$it', 'isA', 'Document']] });
  console.log(documents.map((d) => d.id));
})().catch(console.error);
```

## Install the packages

```bash
npm install @linkedrecords/react @linkedrecords/browser
```

- **`EALLOWGIT` with npm 12:** `@linkedrecords/browser` 0.5.0 and older have a
  dependency that is installed from GitHub, and npm 12 blocks these by default. Use
  0.5.1 or newer.
- **`ERESOLVE`:** `@linkedrecords/react` 0.7.0 and older do not accept
  `@linkedrecords/browser` 0.5. Use 0.7.1 or newer.
- **Without React:** install only `@linkedrecords/browser`.
- **Collaborative text editor:** `@linkedrecords/codemirror` connects CodeMirror 6 to a
  long text. See "Collaborative text" in `references/api.md`.

## Login

**Public client:** the app keeps an access token in the browser. Works across
domains and with the local server. `LinkedRecordsProvider` does this by default.

```ts
import LinkedRecords from '@linkedrecords/browser';

const lr = new LinkedRecords(new URL('http://localhost:6543'), {
  redirect_uri: `${window.location.origin}/callback`,
});
lr.setLoginHandler(() => { lr.login(); });
```

The issuer and client ID come from the server. The `redirect_uri` must be registered
at the identity provider and has to match exactly. The static host has to answer
`/callback` with `index.html`. Vite's dev server does this already.

If the app uses a router, add a `/callback` route that shows a loading state, and
redirect to `/` once `useActorId()` returns an ID.

**Confidential client:** the server keeps the session in an HttpOnly cookie. This only
works if app and server share a domain. Create the client without the second
argument, or pass `config={{ loginHandler }}` to the provider. In this mode
`lr.isAuthenticated()` always returns `false`, so check
`await lr.ensureUserIdIsKnown()` or `useActorId()`.

Log out with `lr.logout()` (public client only).

## Production

- Server image: `ghcr.io/wolfoo2931/linkedrecords`, version 0.5.1 or newer. It needs
  PostgreSQL and an OpenID Connect provider (Auth0, Keycloak, Okta, ...). Never set
  `AUTH_DEV_MODE`.
- Set `CORS_ORIGIN` to a JSON array with the origin of the app.
- The proxy in front of the server has to allow WebSockets.
- Several server instances need Redis. Files should go to S3-compatible storage.
- The frontend is static files. Read the server URL from the build configuration.
- All variables: https://linkedrecords.com/configuration

## Upgrading from an older server

Servers from before 26 December 2026 let users give themselves and others access. A new
server rejects such facts, but the existing ones stay valid. After the upgrade, list the
grants that were not made by the user who created the record or group:

```bash
docker compose exec -T postgres psql -U linkedrecords <<'SQL'
SELECT f.id, f.created_at, u.username AS granted_by, f.subject, f.predicate, f.object
FROM facts f
JOIN facts owner ON owner.predicate = '$isAccountableFor' AND owner.object =
  CASE WHEN f.predicate = '$isMemberOf' AND f.subject NOT LIKE 'us-%'
    THEN f.subject ELSE f.object END
LEFT JOIN users u ON u.id = f.created_by
WHERE f.predicate IN ('$isMemberOf', '$isHostOf', '$canAccess', '$canRead',
  '$canRefine', '$canReferTo')
AND f.created_by <> COALESCE(owner.created_by, owner.subject)
ORDER BY f.created_at;
SQL
```

These are only candidates: grants by legitimate hosts, such as admins who invite people,
are listed too. Let the user decide which ones are wrong. The owner of a record often
cannot delete them with `Fact.deleteAll`, because that also needs rights on the group in
the subject. Back up the database, delete the rows by `id` with SQL
(`DELETE FROM facts WHERE id IN (...)`), and restart the server, which caches permissions.

This does not show which content was changed without permission.

## Errors

| Symptom | Cause |
|---|---|
| `User is not allowed to perform operation` | The server rejected a fact, a read, or a write (403). For facts: an undeclared term, free text as object, no permission on subject or object, or a grant on a record the user may not share. Nothing from the request was saved. |
| `connection lost error: Failed to fetch` in the console before login | Harmless with the local server. The request without a token fails, and the login starts. |
| `Fact.createAll` returns `[]` | Invalid characters (400), or a 403 while an authorization handler is set. |
| `createKeyValue` returns a record without `id` | The request failed and a handler dealt with the error. Check `record.id`. |
| `error creating attribute composition` | A blueprint entry without a value or with an empty one, an unknown `{{name}}`, or a rejected fact. |
| `unauthorized` when creating a record | The record was created, but its creator has no access to it (rule 9 in `SKILL.md`). |
| `createAll` works but others see nothing | A fact without `$it` was dropped, or only a parent record was shared. |
| `Not enough storage space available` | The quota of the accountable user or group is used up. |

Handlers for the whole app: `setAuthorizationErrorHandler`,
`setQuotaViolationErrorHandler`, `setConnectionLostHandler`,
`setUnknownServerErrorHandler`. In React, pass them in the provider's `config`. The provider then no
longer installs its own login handler, so pass `oidcConfig` and `loginHandler` too.

### Failed requests

Some methods do not throw when the server cannot be reached, or when it rejects a
request (403) while an authorization handler is set. Check the result:

| Method | Result of a failed request |
|---|---|
| `Fact.createAll` | `[]` |
| `Fact.deleteAll` | resolves as if it had worked |
| `Record.find` | `undefined` |
| `Record.createKeyValue`, `createLongText`, `createBlob` | a record without `id` |
| `Record.createAll`, `Record.findAll`, `Fact.findAll`, `getUserIdByEmail`, `getMembersOf` | throws |

To see the facts on a local server:

```bash
docker compose exec postgres psql -U linkedrecords -c \
  "SELECT subject, predicate, object FROM facts WHERE subject='kv-...' OR object='kv-...'"
```
