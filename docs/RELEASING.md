# Releasing Card Night Scorekeeper

These rules apply to every release since the first public one (version 1, December 2026).

## Every release

1. Work on a branch in a worktree, never on `main`.
2. Raise the version in **two** places to the same number: `APP_VERSION` in `app.js` and `version` in `version.json` (with a short `notes` line people will see).
3. If files were added or removed, update `files` in `version.json`. A new game also goes in `games`.
4. Add a `## Version N` heading to `CHANGELOG.md`.
5. Open a pull request. Both checks must be green and the change reviewed before merging.

## Never

- **Never change `sw.js`** once the app is public. Browsers install a changed service worker on their own, which updates installed apps past "Update now". It holds no version and no file list for this reason. If the worker itself is broken, fix it under the `sw-change` label and say so in the changelog.
- Never rename the storage prefix `nxcn.` or the cache name `nxcn-app`. Scores live under them.
- Never remove caches or keys that do not start with those names. Other NXLX apps share the web address.
- Never change the web address. Scores belong to it.

## Adding a game

One new file in `games/`, one test file in `tests/` with the same name, one entry each in `games` and `files` in `version.json`. Nothing else changes.
