---
title: npm and Package Management
summary: package.json fields, semantic versioning and ^/~ ranges, the lock file, npm install vs. npm ci, npm scripts, npx, node_modules resolution, supply chain security, workspaces, yarn and pnpm, publishing a package.
---

Every modern front-end project starts with a package manager: React, Vite, test tools, and lint rules all come through npm. Interviews often ask "What's the difference between `^` and `~`?", "Why `npm ci` in CI?", or "Do you commit the lock file?". Behind all of them is a single idea: **the same code should run with the same dependencies on every machine.**

## package.json

It's the project's identity, its scripts, and its list of dependencies:

```json
{
  "name": "@acme/order-panel",
  "version": "1.4.2",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22" },
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "lint": "eslint ."
  },
  "dependencies": {
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  },
  "devDependencies": {
    "typescript": "~6.0.0",
    "vite": "^8.3.8",
    "vitest": "^5.1.0"
  }
}
```

- **`name`:** lowercase and URL-safe. `@acme/` is a **scope**: a namespace reserved for an organization or user.
- **`version`:** a semantic version. It only really matters for published packages.
- **`private: true`:** `npm publish` refuses this package. For applications, it's insurance against publishing by accident.
- **`type: "module"`:** `.js` files in the package are loaded as ES modules (`import`/`export`); a file that needs CommonJS gets the `.cjs` extension. Without this field, `.js` files are treated as CommonJS (newer Node versions can switch to ESM when they see `import` syntax, but stating it explicitly is best).
- **`engines`:** the supported Node version. By default npm only issues a **warning**; `engine-strict=true` in `.npmrc` turns it into an error.
- **`scripts`:** commands run with `npm run <name>` (see below).

### Dependency types

| Field | What for | Who installs it |
| --- | --- | --- |
| `dependencies` | Packages needed at runtime (`react`, `express`) | The project and everyone who installs your package |
| `devDependencies` | Only needed for development and builds (`vite`, `eslint`, `vitest`) | Only the project; skipped with `npm ci --omit=dev` |
| `peerDependencies` | "I work with this, but I don't bring my own copy" (`react` for a component library) | The application that uses the package |
| `optionalDependencies` | Installation shouldn't fail if these can't be installed (platform-specific binaries) | When possible |

Why do `peerDependencies` exist? If a component library put `react` in `dependencies`, the application could end up with **two copies of React**, and hooks would fail with "Invalid hook call". A peer dependency ensures the application's own copy is used. Since npm 7, peer dependencies are installed automatically; if versions conflict, you get an `ERESOLVE` error. `--legacy-peer-deps` turns this check off, but it's a patch, not a fix.

Note: in a front-end application bundled with Vite, everything ends up in the bundle anyway, so the distinction is mostly about organization. On a Node.js server, though, `--omit=dev` shrinks the production image and narrows the attack surface.

## Semantic versioning

`MAJOR.MINOR.PATCH`: **major** is a backward-incompatible change, **minor** a backward-compatible new feature, **patch** a backward-compatible bug fix.

| Notation | Meaning | Accepts | Doesn't accept |
| --- | --- | --- | --- |
| `1.4.2` | Exactly this version | 1.4.2 | 1.4.3 |
| `^1.4.2` | Major fixed | 1.4.3, 1.9.0 | 2.0.0 |
| `~1.4.2` | Major and minor fixed | 1.4.9 | 1.5.0 |
| `^0.4.2` | In 0.x, minor counts as "major" | 0.4.7 | 0.5.0 |
| `>=1.4.2 <2` | Explicit range | 1.x | 2.0.0 |
| `*`, `latest` | Anything | — | Don't use |

`npm install package` saves with `^` by default. `0.x` versions mean "not stable yet", which is why `^` is more cautious there. Ranges don't include pre-releases (`2.0.0-beta.1`) on their own.

Semver is a **promise**, not a guarantee. A patch release can break something too. That's why the installed versions need to be locked.

## package-lock.json

`package.json` states a **range**; the lock file records the versions **actually** installed from that range. It records the whole tree (transitive dependencies included) with exact versions, the download URL (`resolved`), and an integrity hash (`integrity`, sha512).

- In applications, **always commit it.** Otherwise two developers and CI install different trees from the same `package.json`: the "works on my machine" problem.
- Commit it in libraries too (so developers and CI stay consistent). But `package-lock.json` is **not** included in the published package; the versions your users install are decided by their own lock file.
- Don't resolve conflicts in the lock file by hand: resolve the conflict in `package.json` and run `npm install`, and npm regenerates the lock.

| | `npm install` | `npm ci` |
| --- | --- | --- |
| Lock file | Uses it if present; if it doesn't match `package.json`, resolves and **updates** it | **Required**; stops with an error on a mismatch |
| `node_modules` | Updates the existing one | Deletes it and installs from scratch |
| Writes to the lock | Yes | Never |
| Adding a single package | `npm install zod` | Can't |
| Where | Development | CI, Docker images, production installs |

`npm update` upgrades packages within the ranges in `package.json` and updates the lock. `npm outdated` shows which packages are behind, and `npm ls package` shows where a package comes from in the tree.

## npm scripts

```json
{
  "scripts": {
    "prebuild": "npm run lint",
    "build": "vite build",
    "postbuild": "node scripts/report-size.js",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

```bash
npm run build                 # in order: prebuild → build → postbuild
npm test                      # a few scripts like test and start also run without "run"
npm run test -- --coverage    # everything after "--" goes to the script: vitest run --coverage
npm run                       # lists the defined scripts
```

- **`pre<name>` / `post<name>`:** run automatically before and after the script of the same name. Handy, but hidden; writing `"build": "npm run lint && vite build"` explicitly is often more readable.
- While scripts run, `node_modules/.bin` is added to PATH. That's why `"dev": "vite"` is enough, with no global install needed.
- Scripts run in a shell: `cmd.exe` on Windows. `rm -rf dist` or `NODE_ENV=production vite build` don't work there. The fix: small scripts written in Node, or packages like `rimraf` and `cross-env`.

**npx** (or `npm exec`) runs a package's command: it first looks in the local `node_modules/.bin`, and if it isn't there, downloads the package and runs it temporarily (asking for confirmation first).

```bash
npx tsc --noEmit                 # with the project's TypeScript version
npx create-vite@latest my-app    # not installed: downloads, runs, doesn't add it to the project
```

A typo in the package name means running someone else's package. So type the name you give `npx` carefully.

## How node_modules is resolved

When you write `import dayjs from 'dayjs'` in `/app/src/utils/date.js`, Node (and bundlers) search in this order: `/app/src/utils/node_modules`, `/app/src/node_modules`, `/app/node_modules`, `/node_modules`. Once it finds the package, it picks the file based on the `exports` field (or `main`, if absent) in that package's `package.json`.

npm **flattens** the tree (hoisting): transitive dependencies are placed at the top when possible. If two different versions of the same package are needed, one stays at the top and the other is nested inside the package that needs it:

```text
node_modules/
├── express/
├── debug/                 # express's dependency, hoisted to the top
└── legacy-lib/
    └── node_modules/
        └── debug/         # nested because it needs a different major version
```

A side effect of flattening is the **phantom dependency**: you can `import` `debug` even though it isn't in your `package.json`, because another package brought it in. When that package is updated and drops `debug`, your code breaks. Add every package you use explicitly as a dependency.

**Global vs. local installs:** `npm install -g` installs a package machine-wide and adds its command to PATH. The problem: the version isn't tied to the project; it differs on your teammate's machine and in CI, or isn't there at all. Install every project-related tool (TypeScript, ESLint, Vite) as a local `devDependency` and run it from scripts or with `npx`. Pin the Node version too (`engines`, `.nvmrc`, `nvm`/`fnm`/`volta`).

## Security and the supply chain

An average front-end project installs hundreds of transitive dependencies. Each of them runs with the same privileges as your code.

```bash
npm audit                     # reports known vulnerabilities
npm audit --omit=dev          # production dependencies only
npm audit fix                 # fixes with semver-compatible upgrades
npm audit fix --force         # may do major upgrades: things can break, be careful
npm audit signatures          # verifies registry signatures and provenance attestations
```

`npm audit` reports known vulnerabilities, not malicious packages. And not every finding is exploitable: a ReDoS in a package used only by a build tool doesn't have the same priority as an XSS in production.

Known attack paths and countermeasures:

- **Install scripts.** A dependency's `preinstall`/`postinstall` script runs during `npm install` with your user's privileges: it can read environment variables, SSH keys, and npm tokens. In CI, consider `npm ci --ignore-scripts` (or `ignore-scripts=true` in `.npmrc`), and define exceptions for packages that need a native build. pnpm 10 doesn't run dependencies' install scripts by default and requires an allowlist.
- **Typosquatting.** Names that look like popular packages: in 2017 the `crossenv` package posed as `cross-env` and stole environment variables. Before installing, check the name, the download count, and the repository.
- **Compromised maintainer accounts.** In 2018 a malicious dependency was added to `event-stream`; in 2025 the maintainer account behind very widespread packages like `chalk` and `debug` was taken over through phishing, and the same year the "Shai-Hulud" worm spread itself to other packages using stolen tokens. A lock file and `npm ci` prevent a newly published bad version from being installed silently.
- **Committing the lock file** and using `npm ci` in CI: what gets installed is exact, and the `integrity` hash verifies the downloaded package hasn't been altered.
- Few dependencies, automated update PRs (Dependabot, Renovate), 2FA on accounts, short-lived tokens.

To close a vulnerability in a transitive dependency before the package that brings it in is updated, use `overrides`:

```json
{
  "overrides": {
    "semver": "^7.5.2"
  }
}
```

## Workspaces and monorepos

To keep several packages (e.g. a web app, an API client, shared types) in a single repository:

```json
{
  "name": "acme",
  "private": true,
  "workspaces": ["apps/*", "packages/*"]
}
```

```bash
npm install                            # installs all workspaces; local packages are linked with symlinks
npm run build --workspaces --if-present   # build in every workspace that has the script
npm run test -w apps/web               # in just one (name or path)
npm install zod -w packages/shared     # adds a dependency to one workspace
```

A single lock file lives at the root. `apps/web` adds `packages/shared` as a dependency with `"@acme/shared": "*"` and uses it directly from source, without publishing. Growing monorepos add Turborepo or Nx for task ordering and caching.

## yarn and pnpm

| | npm | Yarn (2+) | pnpm |
| --- | --- | --- | --- |
| Lock file | `package-lock.json` | `yarn.lock` | `pnpm-lock.yaml` |
| `node_modules` | Flattened | Plug'n'Play by default: no `node_modules`, a resolution map | Strict layout: only direct dependencies at the top, as symlinks into the `.pnpm` folder |
| Disk | A separate copy per project | Compressed package cache | One content-addressable store, hard-linked into projects |
| Phantom dependencies | Possible | Prevented | Prevented |

The rule: **one** package manager and one lock file per project. The `packageManager` field in `package.json` (`"pnpm@10.x.y"`) documents which one to use. pnpm has become very common in monorepos thanks to its speed and disk savings.

## Publishing a package

```json
{
  "name": "@acme/date-utils",
  "version": "2.1.0",
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "files": ["dist"]
}
```

```bash
npm pack --dry-run            # shows the files that will go into the package
npm version minor             # 2.1.0 → 2.2.0; creates a commit and a git tag
npm publish --access public   # scoped packages are restricted by default
```

- **`files`** is an allowlist: only `dist` is published. It's safer than excluding with `.npmignore`; files like `.env` don't leak.
- **`exports`** defines the package's public entry points; internal files that aren't listed can't be `import`ed.
- A published version number can never be reused. Instead of pulling a broken release, mark it with `npm deprecate` and publish a new patch.
- Publish from CI, not from your local machine: npm's "trusted publishing" (OIDC) support needs no long-lived token and attaches provenance information proving which repository and which build the package came from.

## Asked in interviews

- **"Difference between `^1.2.3` and `~1.2.3`?"** `^` fixes the major (1.x), `~` fixes the major and minor (1.2.x). In `0.x`, `^` fixes the minor too.
- **"Difference between `npm install` and `npm ci`?"** `ci` does a clean install exactly from the lock file and never writes to the lock; it errors on a mismatch. Use `ci` in CI and Docker.
- **"Do you commit the lock file?"** Yes. For reproducible installs and integrity checks. It's committed in libraries too, but isn't included in the published package.
- **"What are `peerDependencies` for?"** So that a plugin or component library uses the application's single copy of the host package (like React).
- **"There's a critical vulnerability in a transitive dependency. What do you do?"** I find where it comes from with `npm ls package`; I update the package that brings it in, and if that's not possible, I force the fixed version with `overrides`; then I run the tests.
- **"Why is pnpm faster and safer?"** It stores packages once in a single store and links them; its strict `node_modules` layout prevents phantom dependencies.

## Summary

- `package.json` holds ranges; the lock file holds what's actually installed. Commit the lock, use `npm ci` in CI.
- `^` fixes the major, `~` fixes the minor; semver is a promise, not a guarantee.
- Runtime dependencies go in `dependencies`, tools in `devDependencies`, "the user's copy" in `peerDependencies`.
- Scripts run with `node_modules/.bin`; install tools locally, not globally.
- Dependencies run with your privileges: against install scripts, typosquatting, and compromised accounts, use a lock file, `npm audit`, few dependencies, and careful updates.
