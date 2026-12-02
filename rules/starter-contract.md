# Starter contract — the interface the plugin relies on

The **starter carries all guidelines and the whole tech stack**: layers, conventions, security model, vendors,
UI, data, CI. The plugin is a control plane over it and **copies none of that**. This file lists only what the
plugin *reads from* or *calls on* the starter, so a change there is a one-line fix here. Everything else is
answered by the product's own docs, which win at runtime: `AGENTS.md`, `README.md` (section 12, *Making a change*), and
the README of every folder you touch (their *Where things go*, *Boundaries*, *Rules* and *How to extend*).

`node scripts/check-starter-refs.mjs` verifies the paths named here against a starter checkout.

## The starter and its core

The starter is the product zone only: `apps/*`, `branding/`, `plugins/*`, `neon.ts` and the root configuration. The
`@jairus/*` core is **not in the repository**: every app installs it from the registry that `.npmrc` names
(its registry line for the `@jairus` scope: `JAIRUS_REGISTRY_URL`, else the local development registry), all
`@jairus/*` dependencies pinned to one exact version. The root `jairus.json` (`{ "version": "<x.y.z>" }`) records
that version; the starter ships it, and `bin/copy-starter.mjs` writes it only for a starter without one. The core's
own `jairus check` reads it, and `jairus use <version>` moves every `@jairus/*` dependency and `jairus.json`
together.

Core documentation ships inside each installed package. Every core package is a dependency of the portal, so after
`pnpm install` the README of `@jairus/<name>` is at `apps/portal/node_modules/@jairus/<name>/README.md`. In this
plugin, "the `@jairus/plugin-kit` README" means that file.

## What the plugin reads

| Need | Where | Used by |
|---|---|---|
| Is it a starter, and which commit | root `package.json` `name` = `jairus-starter`; `starter.sha` in `.jairus/jairus.json` | `copy-starter`, `init` |
| Runtime and package manager | root `package.json` `engines` and `packageManager`, `.nvmrc` | `doctor`, the bootstrap card (F4) |
| The core and its registry | `.npmrc` (the registry line for the `@jairus` scope) and the pinned `@jairus/*` version in `package.json` | `doctor`, `copy-starter` |
| Environment variables | each app's `apps/<app>/.env.example` (names, grouped by section; the app's tests keep it equal to what the app reads) and the env matrix in the `@jairus/config` README | the bootstrap and environment cards |
| What is still missing | the starter CLI refuses with exit 2 before touching anything and names the missing groups (`apps/cli/README.md`) | the environment card |
| Where a change goes, zones, rules | `README.md` section 12 (the tables *Where a change goes* and *Zone*), each folder README, rules tagged `[lint]` `[type]` `[test]` `[review]` | designer, developer, reviewer |
| Plugin authoring | `plugins/README.md`, the `@jairus/plugin-kit` README | designer, developer, extender |
| Product configuration | `branding/README.md` | designer, developer |

## What the plugin calls

```
pnpm install
pnpm gate:core                        # the build checks (rules/gates.md)
pnpm exec jairus check                # the core is untouched and on one version (the zone check)
pnpm exec jairus use <version>        # an upgrade card: every @jairus/* dependency and jairus.json, then install
pnpm dev
TARGET_ENV=<env> pnpm db:setup        # also db:migrate | db:provision | db:seed | db:verify-rls
pnpm auth:setup --yes · pnpm env:setup --yes
```

CI shipped by the starter: `ci.yml` (required check `validate`), `db.yml`, `security.yml`. It ships **no
deploy workflow**: QA release (`rules/gates.md` Gates 7–8, F10) is blocked until it does.

## What the plugin edits when it scaffolds or enables a plugin

`plugins/<id>/` (a new package), `branding/src/features.ts`, the one plugin list `plugins/index.ts`
(`@product/plugins`, read by every app), and `"@product/plugin-<id>": "workspace:*"` in `plugins/package.json`.
The contribution kinds of `definePlugin` are the Extension plan vocabulary (`bin/lib/feature.mjs`).

## Zones and the closed core

| Zone | Where | Rule for every agent |
|---|---|---|
| Core | `@jairus/*`, installed from the registry (`node_modules`), never in the repository | **read only.** Never edited, patched, overridden or copied in; extended only through configuration, ports, props, slots and plugin contributions. Its version changes only through an upgrade card |
| Product | `plugins/*`, `branding/`, `apps/*` (route files and wiring), `neon.ts` | editable |

The zone check is `pnpm exec jairus check` (`rules/gates.md` → Build checks): it refuses a patched `@jairus/*`
package, a local package named `@jairus/*`, an override or path that redirects one, a redefined design token, and
`@jairus/*` dependencies on more than one version or on a version other than `jairus.json`'s. Any failure is a
`[BLOCKER]`. A need the core cannot express is never worked around: it is an **extension request**, recorded as a
`starter-gap` card (`rules/pipeline.md`).

## How the starter's rules become review criteria

Every starter README tags each rule with how it is enforced. The reviewer treats the rules tagged
**`[review]`** (and any `[test]` the build does not run) in the READMEs of the folders a diff touches as its
checklist, in addition to the plugin's own checks (`rules/quality-gate.md`). `[lint]`, `[type]` and `[test]`
rules are enforced by `pnpm gate:core`.

## Known starter limits the plugin states instead of hiding

Portal and admin screens are skeletons; page and slot contributions do not exist; there is no `businessTable()`
helper (plugins write the standard table by hand); no deploy workflow; no machine-readable requirements
manifest (the plugin parses the apps' `.env.example` files); no command that derives local connection strings from the Neon API
key; the hosted registry for releases is not chosen, so a product installs the core from the local development
registry until it is.
