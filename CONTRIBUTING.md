# Contributing

Read [`README.md`](README.md) and [`docs/`](docs). The client embeds [ui-console](https://github.com/sc-boardgame/ui-console) at the revision pinned in [`.console-ref`](.console-ref).

Node.js 26.

```sh
npm ci
npm run lint
npm test
```

- Open an issue first for larger changes.
- PR titles follow [Conventional Commits](https://www.conventionalcommits.org/) (`fix:`, `feat:`, ...); PRs are squash-merged.
- Logic changes need tests.
- No artwork, card scans or rulebook pages from the published game.

Contributions are licensed under the [AGPL-3.0-or-later](LICENSE).
