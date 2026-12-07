---
title: Webpack and Module Bundling
summary: Why you need a bundler, Webpack's core concepts, a sample configuration, the dev server and HMR, code splitting, tree shaking, caching with content hashes, source map types, environment variables, bundle analysis, and modern alternatives like Vite and esbuild.
---

The browser can't run the code you write as is: it doesn't understand TypeScript or JSX, it can't resolve bare package names like `import React from 'react'`, and downloading hundreds of small files one by one is slow. A **bundler** turns this source code into minified, cache-friendly files the browser can load. Webpack was the standard for this job for years and still runs in a great many enterprise projects. New projects, however, mostly choose Vite; this project uses Vite on the web side too.

## What a bundler does

- **Module resolution:** follows the chain of `import` and `require` to build a **dependency graph**; finds bare package names in `node_modules`.
- **Transpiling:** converts TypeScript, JSX, and newer JavaScript syntax into code the target browsers understand.
- **Minifying:** strips whitespace and comments, shortens local variable names, drops dead code.
- **Assets:** treats CSS, images, and fonts as modules too; `import logo from './logo.svg'` returns a URL.
- **Optimization:** code splitting, removing unused exports (tree shaking), content-hashed file names.

## Core concepts

| Concept | What it does | Example |
| --- | --- | --- |
| **entry** | The file where the graph starts | `./src/index.tsx` |
| **output** | Where the output files go and what they're called | `dist/js/[name].[contenthash:8].js` |
| **loader** | Transforms **a single file**; Webpack only knows JS and JSON, everything else comes through loaders | `babel-loader`, `ts-loader`, `css-loader` |
| **plugin** | Hooks into **the build as a whole**: emits files, optimizes, defines variables | `HtmlWebpackPlugin`, `MiniCssExtractPlugin`, `DefinePlugin` |
| **mode** | A predefined set of settings | `development`: fast builds, readable output. `production`: minification, tree shaking, `process.env.NODE_ENV` |

The difference between a loader and a plugin is an interview classic: a loader is a **per-file** transformer (source in, source out), while a plugin attaches to hooks in the build lifecycle.

## A sample configuration

```javascript
// webpack.config.js (CommonJS)
const path = require('path');
const webpack = require('webpack');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

module.exports = (env, argv) => {
  const isProd = argv.mode === 'production';

  return {
    entry: './src/index.tsx',
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: isProd ? 'js/[name].[contenthash:8].js' : 'js/[name].js',
      publicPath: '/',
      clean: true,                                  // cleans dist on every build
    },
    resolve: {
      extensions: ['.tsx', '.ts', '.js'],
      alias: { '@': path.resolve(__dirname, 'src') },
    },
    module: {
      rules: [
        { test: /\.[jt]sx?$/, exclude: /node_modules/, use: 'babel-loader' },
        {
          test: /\.css$/,
          // loaders run right to left: css-loader first, then style-loader or extraction
          use: [isProd ? MiniCssExtractPlugin.loader : 'style-loader', 'css-loader'],
        },
        { test: /\.(png|jpe?g|svg|webp)$/i, type: 'asset' },   // data URL if small, separate file if large
        { test: /\.woff2?$/i, type: 'asset/resource' },          // always a separate file
      ],
    },
    plugins: [
      new HtmlWebpackPlugin({ template: './public/index.html' }),   // injects the script tags
      isProd && new MiniCssExtractPlugin({ filename: 'css/[name].[contenthash:8].css' }),
      new webpack.DefinePlugin({
        __API_URL__: JSON.stringify(process.env.API_URL ?? '/api'),
      }),
    ].filter(Boolean),
    devtool: isProd ? 'source-map' : 'eval-cheap-module-source-map',
    devServer: {
      port: 3000,
      hot: true,
      historyApiFallback: true,                     // SPA: unknown paths fall back to index.html
      proxy: [{ context: ['/api'], target: 'http://localhost:5080' }],
    },
    optimization: {
      splitChunks: { chunks: 'all' },
      runtimeChunk: 'single',
    },
  };
};
```

```json
{
  "presets": [
    ["@babel/preset-env", { "useBuiltIns": "usage", "corejs": 3 }],
    ["@babel/preset-react", { "runtime": "automatic" }],
    "@babel/preset-typescript"
  ]
}
```

- **babel-loader** only **strips** TypeScript; it doesn't type-check. Types are checked separately with `tsc --noEmit`. `@babel/preset-env` reads the target browsers from the `browserslist` setting. **ts-loader** uses the real TypeScript compiler; for speed it's paired with `transpileOnly: true` and `ForkTsCheckerWebpackPlugin`, which type-checks in a separate process.
- **css-loader** turns the `@import`s and `url()`s inside CSS into module dependencies. **style-loader** injects the CSS into the page at runtime with a `<style>` tag (fast in development, HMR-friendly). In production, **MiniCssExtractPlugin** extracts the CSS into separate `.css` files: independent of the JS, downloaded in parallel, and cached.
- **Asset modules** (Webpack 5) replaced the old `file-loader`/`url-loader`: `asset/resource` is a separate file, `asset/inline` a data URL, and `asset` chooses by size (default threshold 8 KB).

## Dev server and HMR

`webpack serve` (webpack-dev-server) serves the compiled files **from memory** without writing them to disk and recompiles on changes. **HMR** (Hot Module Replacement) swaps only the changed module in the running application without reloading the page. In React, keeping component state requires the React Refresh plugin. `proxy` forwards API requests to the back end during development; because the requests go to the same origin, no CORS setup is needed.

## Code splitting

With one giant bundle, the user downloads the entire application even if they only open the login page. Code splitting breaks the bundle into pieces (chunks) that load when needed.

```javascript
import { lazy, Suspense } from 'react';

// A dynamic import produces a separate chunk; it's downloaded when the page is first opened
const ReportsPage = lazy(() => import('./pages/ReportsPage'));

// Webpack-specific "magic comments": chunk name and prefetching while idle
const loadCharts = () => import(/* webpackChunkName: "charts", webpackPrefetch: true */ './charts');
```

- **Route-based splitting** is where you gain the most; heavy components (editors, charts, maps) are good candidates too.
- **`splitChunks: { chunks: 'all' }`** extracts code that comes from `node_modules` and code shared between chunks into separate chunks. Libraries change less often than application code, so they stay in the browser cache longer.
- **`runtimeChunk: 'single'`** moves Webpack's chunk-loading code into a separate small file, so a change in one chunk doesn't break the hashes of the others.

## Tree shaking and sideEffects

**Tree shaking** means dropping exports that are never used from the bundle. ES module `import`/`export` is **static**, so it can be analyzed at build time; CommonJS `require` can be computed at runtime, so it can't.

```javascript
import { debounce } from 'lodash-es';   // ESM: only debounce goes into the bundle
import _ from 'lodash';                 // CommonJS: the whole library goes in
```

In `production` mode, Webpack marks the exports that are used, and the minifier (Terser) removes the rest. Even if none of a module's exports are used, the module may have a **side effect** (modifying something global, injecting CSS), so Webpack keeps it by default. A library declares this in `package.json`:

```json
{
  "sideEffects": ["*.css", "./src/polyfills.js"]
}
```

`"sideEffects": false` means "none of my files have side effects"; in that case, don't forget to list CSS imports too, or the styles disappear. Common reasons tree shaking breaks: CommonJS packages, Babel converting modules to CommonJS (`modules: 'commonjs'` in `preset-env`), large "barrel" `index.js` files that re-export everything, and side-effectful code at a module's top level.

## Content hashes and caching

`[contenthash]` is computed from the file's content: as long as the content doesn't change, neither does the name. That makes this caching strategy possible:

| File | `Cache-Control` | Why |
| --- | --- | --- |
| `js/main.3f9c2ab1.js`, `css/...`, images | `public, max-age=31536000, immutable` | The name changes with the content; a file with the same name never changes |
| `index.html` | `no-cache` | It must be able to bring the new hashed file names on every visit |

When a new version ships, only the names of the changed chunks change; users don't re-download unchanged library chunks. Using a hash that changes on every build, like `[fullhash]`, throws this advantage away.

## Source maps

A source map maps a position in minified code to the original file, line, and column. You need it when debugging in DevTools and when reading stack traces in error tracking tools. In Webpack, you choose it with `devtool`:

| `devtool` | Quality | Use |
| --- | --- | --- |
| `eval-cheap-module-source-map` | Original source, line mapping only; fast rebuilds | Development (common choice) |
| `eval-source-map` | Original source, line and column; slower | Development, best quality |
| `source-map` | A separate `.map` file, full quality; slow | Production |
| `hidden-source-map` | The `.map` is generated, but the bundle doesn't reference it | Production: uploaded to an error tracker (like Sentry), not served to the browser |
| `nosources-source-map` | Stack traces show file and line, but not the source code itself | Production |

Types containing `eval` run the code with `eval()`, so they aren't used in production. Public `.map` files hand out your source code in readable form; that's not a security hole in itself (front-end code is already in the browser), but comments and internal structure become visible too. Most teams use `hidden-source-map` in production and upload the maps only to their error tracker.

## Environment variables

`DefinePlugin` does **text replacement** at build time: the `__API_URL__` expression in the code is replaced with the code of the given value. Because the value is inserted as a piece of code, strings must be wrapped with `JSON.stringify`; otherwise `/api` goes into the code as an unquoted expression.

- `mode` defines `process.env.NODE_ENV` itself; libraries like React use it to drop development warnings in production.
- Webpack 5 doesn't carry Node's `process` object into the browser; an undefined `process.env.X` throws a `ReferenceError` at runtime.
- **Every value that goes into the bundle is public.** Secrets like API keys or database passwords never go into a front-end build.

In Vite, the equivalent is `import.meta.env`: only variables prefixed with `VITE_` are exposed to client code, so a secret variable doesn't end up in the bundle by accident.

## Bundle analysis

```bash
npx webpack --mode production --profile --json > stats.json
npx webpack-bundle-analyzer stats.json
```

The analyzer shows each chunk as boxes sized by the modules inside it. What to look for: two versions of the same library, large libraries bundled in full (`lodash`, icon sets, every locale file of a date library), heavy components in the main chunk that could be lazy-loaded. Budgets such as `performance.maxEntrypointSize` produce a build warning when a limit is exceeded.

## Modern alternatives

**Vite** uses two separate strategies:

- **It doesn't bundle in development.** It relies on the browser's native ES module support: the browser requests each `import` as a separate request, and Vite transforms only the requested file on the spot (TS, JSX). That's why startup time is nearly independent of the application's size, and HMR refreshes only the changed module. Dependencies in `node_modules`, however, are **pre-bundled** once: CommonJS is converted to ESM, and packages with hundreds of files are reduced to a single file.
- **It bundles for production.** Loading hundreds of modules over the network is still slow, so it does a classic build. Up to Vite 7, this was done with Rollup and pre-bundling with esbuild. Since Vite 8, both have been replaced by **Rolldown**, written in Rust with a Rollup-compatible API; the default JS minifier also became Oxc. This project uses Vite 8.

This project's `web/vite.config.ts` file shows how short the equivalent of the Webpack configuration above is. TS/JSX, CSS, assets, HTML, and content hashes are built in; you only write what's different:

```javascript
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    target: 'es2022',
    // the Monaco editor is a large, separate, lazily loaded chunk
    chunkSizeWarningLimit: 5000,
  },
});
```

**esbuild** is an extremely fast bundler and transformer written in Go. It's mostly used not on its own but as a building block of other tools (older Vite versions, tsup). It's enough for bundling libraries and Node scripts; but it doesn't type-check, doesn't offer a dev server with HMR, and its code splitting only works with ESM output. Other names in the ecosystem: **Rspack**, Rust-based with a Webpack-compatible API, and **Turbopack**, the Next.js bundler.

| Situation | Choice |
| --- | --- |
| A new SPA or library | Vite |
| A large, mature Webpack project; custom loaders and plugins, micro front ends with Module Federation | Stay on Webpack or move to Rspack |
| A framework like Next.js | The framework's own tool |
| Bundling a library, CLI, or Node script | esbuild or tools built on it |

The concepts are tool-independent: entry points, transpiling, code splitting, tree shaking, content hashes, and source maps all exist in Vite too.

## Asked in interviews

- **"Difference between a loader and a plugin?"** A loader transforms a single file (TS to JS, CSS to a module). A plugin hooks into the build as a whole (generating HTML, extracting CSS, defining variables).
- **"How does tree shaking work, and when doesn't it?"** Unused exports are marked thanks to ESM's static structure, and the minifier removes them. CommonJS, side-effectful modules, and a wrong `sideEffects` declaration prevent it.
- **"Why `[contenthash]` in file names?"** So unchanged files can be cached forever, and changed ones arrive immediately under a new name. `index.html` isn't cached.
- **"Why is Vite so fast in development?"** It doesn't bundle the source code; it transforms the module the browser asks for, when it's asked for. Dependencies are pre-bundled once.
- **"The bundle grew to 3 MB. What do you do?"** I find what takes up space with the analyzer; lazy-load routes and heavy components; replace big libraries with lighter or tree-shakable alternatives; clean up duplicate versions; set a budget.
- **"Do you use source maps in production?"** Yes, but usually hidden: the maps are uploaded to the error tracker, not served to everyone.

## Summary

- A bundler builds the module graph, transpiles and minifies code, processes assets, and produces browser-ready files.
- Webpack: entry, output, loader (per file), plugin (the whole build), mode.
- Performance: route-based code splitting, tree shaking with ESM, `sideEffects`, long-term caching with `[contenthash]`.
- A fast `eval` source map in development, a separate and preferably hidden map in production. Every variable in the bundle is public.
- Vite for new projects (native ESM in development, a Rolldown/Rollup build in production); Webpack or Rspack for existing large projects.
