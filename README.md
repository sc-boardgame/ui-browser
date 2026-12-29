# StarCraft: The Board Game in the browser

[![CI](https://github.com/sc-boardgame/ui-browser/actions/workflows/ci.yml/badge.svg)](https://github.com/sc-boardgame/ui-browser/actions/workflows/ci.yml)
[![CodeQL](https://github.com/sc-boardgame/ui-browser/actions/workflows/codeql.yml/badge.svg)](https://github.com/sc-boardgame/ui-browser/security/code-scanning)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/sc-boardgame/ui-browser/badge)](https://scorecard.dev/viewer/?uri=github.com/sc-boardgame/ui-browser)
[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=sc-boardgame_ui-browser&metric=security_rating)](https://sonarcloud.io/summary/overall?id=sc-boardgame_ui-browser)
[![License](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

Play a digital version of *StarCraft: The Board Game* and its *Brood War* expansion in your browser,
on a 3D map with unit models, cards and battles. It works on desktops and phones.

![The galaxy map during the Execution Phase](docs/images/map.jpg)

- Play the whole game on the map: drag units, place orders, build and fight battles.
- Chat with the other players, including AI players.
- Try the interface without a server, on built-in example data.

![Placing cards in a battle](docs/images/battle.jpg)

The project is split into [`rulesEngine`](https://github.com/sc-boardgame/rulesEngine) (the
rules), [`server`](https://github.com/sc-boardgame/server) (runs one game),
[`ui-browser`](https://github.com/sc-boardgame/ui-browser) and
[`ui-console`](https://github.com/sc-boardgame/ui-console) (the clients) and
[`ai`](https://github.com/sc-boardgame/ai) (computer players).

## Getting started

You need Node.js 22 or newer and a checkout of `ui-console` next to this one:

```sh
git clone https://github.com/sc-boardgame/ui-console
git clone https://github.com/sc-boardgame/ui-browser
npm --prefix ui-console install
cd ui-browser
npm install
npm run dev
```

The first start takes a minute or two, because it scales the artwork down. Then open
<http://localhost:5173>. Without a server you see example data.

To play a real game:

1. Start a [`server`](https://github.com/sc-boardgame/server) on the same computer. It prints a token
   for each player.
2. In the browser, open **Menu > Open Console**, paste a token and press **add seat**. Leave the
   server address empty.

Add the tokens of both players to play both sides, or let the
[`ai`](https://github.com/sc-boardgame/ai) take one. If the server runs somewhere else, start the
client with `VITE_SC_SERVER=http://<host>:7070 npm run dev`.

## Development

```sh
npm run lint
npm test
npm run build
```

The app uses React, three.js (React Three Fiber) and zustand.

| Directory | Contents |
|---|---|
| `src/scene/` | The 3D map |
| `src/hud/` | Everything on top of the map: menus, cards, battles |
| `src/live/` | Turns server data into what the map shows, and gestures into moves |
| `src/console/` | The console panel, built on `ui-console` |
| `src/engine/` | The interface to the game data, and the example data |
| `src/state/` | Stores |
| `public/` | Original artwork. The app uses smaller copies made by `npm run prep-derivatives` |

To build the container image, run this from the directory that holds both checkouts:

```sh
docker build -f ui-browser/Dockerfile -t ui-browser .
docker run --rm -p 8080:8080 ui-browser
```

The image serves the app at <http://localhost:8080/play/>; the build argument `UI_BASE_PATH` changes
the path.

## Documentation

- [`docs/design/ui-design.md`](docs/design/ui-design.md): how the client works, chapter by chapter.
- [`docs/ui-element-hookup-guide.md`](docs/ui-element-hookup-guide.md): how to connect a new control
  to a game command.
- [`deploy/`](deploy/README.md): container image, Helm chart and deployment.

## Contributing

Bug reports and pull requests are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md). Report
security problems privately, as described in [SECURITY.md](SECURITY.md).

## License

[AGPL-3.0-or-later](LICENSE). This is an unofficial fan project, not affiliated with Blizzard
Entertainment or Fantasy Flight Games. Game artwork, card text and rules belong to their owners
and are not covered by the license; see [NOTICE](NOTICE).
