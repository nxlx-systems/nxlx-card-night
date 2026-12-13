# Card Night Scorekeeper

Learn classic card games and keep their scores. One small app for any phone, tablet or computer. It works offline, needs no account, and nothing leaves the device.

In development. Not released yet. Version 1 will cover Cribbage, Rummy, Scopa, Spades, Hearts and Euchre.

## What is here

| File | What it is |
| --- | --- |
| `index.html`, `app.css`, `app.js` | The shell: game shelf, players, setup, saving |
| `games/` | One file per game. Each holds its scoring rules and its score screen |
| `tests/` | Scoring tests for each game, and the static checks |
| `sw.js` | The offline copy. Never changes between releases |
| `version.json` | The version, the list of app files, and the games on the shelf |
| `docs/RELEASING.md` | How a release is made |

## Running it

Serve the folder with any static web server and open it in a browser. There is no build step.

## Checks

```
node tests/static.mjs
node --test
```
