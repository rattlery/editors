# editors

Editor packages for `rtly lsp`.

## Where things are

| Path | What |
| --- | --- |
| vscode/ | The VS Code extension, one source for both stores. TypeScript, esbuild. |
| zed/ | The Zed extension, Rust built to wasm. It only starts `rtly lsp`. |
| jetbrains/ | The plugin for JetBrains IDEs. Kotlin on LSP4IJ, checked by the jetbrains workflow. |
| grammar/ | Rattle and AnTT grammars, copied. NOTICE names the source commit. Never edit them here. |
| rtly.version | The one pin of the bundled rtly. |
| scripts/ | pack (the packages from a verified rtly) and store (publish a signed release). |
| tests/ | standin, a fake rtly for the tests, and sample projects. |

## Commands

- `make gate` runs every check.
- In `jetbrains/`: `gradle check test verifyPlugin` (Java 21, CI only). The workflow names what it needs first.
- In `vscode/`: `npm test` (no editor, safe anywhere), `npm run e2e` (starts VS Code, CI only).

## Hard rules

- The extension holds no knowledge and no words about packages. They live in `rtly lsp`.
- Settings and commands start `rattlery.`. `rattle.` and the task type `rattle` belong to other extensions.
- No process is started in an untrusted folder. Nothing is written or asked at start. No telemetry.
- The name, id and publisher are set in `vscode/package.json` only.
- An rtly is packed only from a published release with a good root signature, hash and attestation.
- The stores get only the files of a published release. They are never ahead of GitHub.
- zed/ defines no language and downloads nothing: it attaches to `Rattle` and `TOML` and finds the user's rtly.
- jetbrains/ sets `stats` and `extension` for rtly only after the user said yes to naming the IDE.
- TypeScript stays on 6.0 until typescript-eslint accepts 7.
