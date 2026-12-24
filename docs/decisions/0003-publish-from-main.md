# 0003: Publish from main

- **Status:** accepted by the owner
- **Date:** 2026-12-25

## Context

Speed, feel, and the final look are judged on the owner's own computer. The cloud containers that build the game have no graphics card, so the owner needs a version that opens in a browser without a local setup.

## Decision

`.github/workflows/pages.yml` publishes the production build to GitHub Pages after every push to `main`. It runs the tests first and publishes nothing if they fail. It can also be started by hand.

## Consequences

- Anyone with the address can open the current version of `main`.
- A merge is a release to the public address, so it needs the owner's approval, as `CLAUDE.md` already requires.
- A branch cannot be tried at the public address before it is merged. Run it locally instead.
- Reverting a commit on `main` publishes the earlier version again.
