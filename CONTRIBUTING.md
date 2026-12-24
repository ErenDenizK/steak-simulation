# Contributing

These rules apply to every change, whether a person or an agent makes it.

## Language

Everything in the repository is in English: identifiers, comments, file and folder names, documentation, interface text, test names, branch names, commit messages, and pull requests. Use American spelling and plain, direct sentences.

## Branches

`main` is always in a releasable state. Work happens on short-lived branches cut from `main`, one concern per branch, named `<type>/<short-kebab-case-summary>`.

| Type | Use it for | Example |
|---|---|---|
| `feat` | New behavior a user can notice | `feat/tilt-pan` |
| `fix` | A defect | `fix/butter-burns-early` |
| `perf` | Speed or memory, same behavior | `perf/instanced-props` |
| `refactor` | Structure, same behavior | `refactor/split-scene` |
| `docs` | Documentation only | `docs/heat-model` |
| `test` | Tests only | `test/energy-balance` |
| `build`, `ci`, `chore` | Tooling, pipelines, upkeep | `ci/pages-deploy` |
| `spike` | An experiment that may be thrown away | `spike/baked-lighting` |

A `spike` branch never merges as is. Bring the part worth keeping back on a branch of another type.

## Commits

Follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/): `<type>(<optional scope>): <summary>`.

- Write the summary in the imperative, in lower case, with no final period, in 72 characters or fewer.
- Make each commit one logical change that builds and passes the tests.
- Use the body to say why, not what. Wrap it at 72 columns.
- Mark a breaking change with `!` and a `BREAKING CHANGE:` footer.

```text
feat(pan): let fat pool toward the lowered edge

Basting felt arbitrary because fat was spread evenly. Tracking the
tilt gives the spoon a visible target.
```

## Pull requests

- Every change reaches `main` through a pull request. Keep it small enough to review in one sitting.
- The title follows the commit format, because pull requests are squash-merged and the title becomes the commit on `main`.
- Fill in the template. A visual change needs before and after screenshots. State what you did not test.
- All checks must pass. Read your own diff in full before asking for review.
- The owner approves anything that changes the look, the feel, or the scope. Delete the branch after merging.

## Code standards

- Write new code in TypeScript with `strict` enabled. Type checking, ESLint, and the production build finish with zero errors and zero warnings.
- Prettier owns formatting. Do not hand-format or compress code onto long lines.
- Use descriptive names: `camelCase` for values and functions, `PascalCase` for types and classes, `UPPER_SNAKE_CASE` for true constants, `kebab-case` for files.
- Put units in names or types when a number has one: `thicknessMeters`, `surfaceCelsius`.
- Keep the simulation core free of rendering and DOM code, so it can be tested alone.
- Give each module one responsibility. Delete dead code instead of commenting it out.
- Comment on why, on physical assumptions, and on sources. Do not restate the code.
- Test the core with real assertions: known solutions, conservation, determinism. Never weaken a test to make a change pass.
- Pin dependencies with the lockfile. Justify each new dependency in the pull request.

## Documentation

Follow the [Google developer documentation style guide](https://developers.google.com/style): present tense, active voice, second person, sentence-case headings.

| Document | Purpose |
|---|---|
| `README.md` | What this is, how to run it, what is known not to work |
| `docs/brief.md` | What to build, in what order, and when to stop |
| `docs/architecture.md` | Modules, data flow, and the reasons behind the boundaries |
| `docs/decisions/` | One numbered record per significant decision: context, decision, consequences |
| `CHANGELOG.md` | User-visible changes, in the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format, from the first release on |

Document exported functions and types with TSDoc. Update the documents in the same pull request as the code. Separate measured values from estimates, and link the source of every borrowed number or asset.

## Versions

Releases follow [Semantic Versioning](https://semver.org/) and are tagged `vX.Y.Z` on `main`.

## Public repository

Never commit secrets, personal information, private notes, or assets without a clear license. List third-party assets in `docs/assets.md` with their source and license.
