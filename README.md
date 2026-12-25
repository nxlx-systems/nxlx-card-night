# Card Night Scorekeeper

Learn classic card games and keep their scores. One small app for any phone, tablet or computer. It works offline, needs no account, and nothing leaves the device.

Covers Cribbage, Rummy (with Gin Rummy and Rummy 500), Scopa, Hearts, Spades, Euchre, Kaiser and Canasta.

- Open the app: https://nxlx-systems.github.io/nxlx-card-night/
- Get it on Gumroad (free, pay what you want): https://nxlx.gumroad.com/l/card-night-scorekeeper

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

## Licence

The code is shared under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). You may use, study and change it for any noncommercial purpose, including personal use and use by charities, schools and public bodies. Selling it, or using it to make money, needs written permission from NXLX.Systems. The name Card Night Scorekeeper and the app icon are not covered by the licence.
