# 0002: TypeScript toolchain

- **Status:** in use, pending owner review
- **Date:** 2026-12-25

## Context

The prototype was JavaScript with Turkish names and many statements on one line. `CONTRIBUTING.md` requires strict TypeScript, ESLint, and Prettier, and a simulation core that is free of rendering and DOM code. Stage 0 of the [brief](../brief.md) moves the prototype to these standards without changing behavior, numbers, or look.

## Decision

- **TypeScript 6.0, not 7.** `typescript-eslint` 8.77 supports TypeScript versions below 6.1. Move to version 7 when `typescript-eslint` supports it.
- **No test framework.** Node.js 22.18 and later run TypeScript files directly by removing the types. The tests keep the built-in runner, so the repository needs no extra dependency. In return, imports include the `.ts` extension, and `erasableSyntaxOnly` forbids syntax that Node.js cannot remove, such as enums and parameter properties.
- **Two type checks.** The second one, in `test/tsconfig.json`, checks the simulation core and the tests without the DOM library. It fails if the core uses the browser. An ESLint rule rejects imports from outside `src/simulation/`.
- **Type-aware linting with zero warnings.** ESLint uses the recommended and stylistic sets of `typescript-eslint`. Prettier owns formatting, with single quotes and 100 columns. It skips Markdown, because it would pad the tables.
- **GLSL stays in TypeScript template literals.** Separate `.glsl` files would need a plugin, and the shaders are assembled from shared parts.
- **One name for each physical quantity.** Names carry the unit, as in `thicknessMeters` and `surfaceCelsius`. Comments mark tuned values as tuned.

## Consequences

- `npm run check` runs everything that CI runs.
- Node.js 22 versions before 22.18 no longer work.
- The checks do not cover rendering. A script compared the old and new versions in 28 frames of one round, and the pull request records the result.
- Gate 1 replaces much of the visual code. That code is translated and typed, but its structure and look are deliberately not improved.
