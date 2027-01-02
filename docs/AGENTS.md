<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Writing style

Before writing or editing prose in `content/` or `drafts/`, read `../skills/writing-style/SKILL.md` and follow it. When a correction would apply to other texts too, add it there with the before and after.

## Getting started guide

`content/docs/getting-started.mdx` is verified by `../bin/verify-getting-started.mjs`, which `../.github/workflows/getting-started.yml` runs on pull requests and daily. When you change the guide, check that both are still in sync with it:

- The script reads commands and code from the guide, but its `STEPS` list must contain every code block in order.
- The checks in the script must cover the behavior the text describes. The script does not notice when only the text changes, so adapt the checks by hand.
- Run `npm run verify:getting-started` in the repository root (needs Docker and Chrome). This does not build the server: it uses the local `ghcr.io/wolfoo2931/linkedrecords:latest` image, or downloads it. To verify server changes, first run `docker build -t ghcr.io/wolfoo2931/linkedrecords:latest .`
