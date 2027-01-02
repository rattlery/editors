# editors

Editor packages for `rtly lsp`.

## Where things are

| Path | What |
| --- | --- |
| vscode/ | The VS Code extension, one source for both stores. TypeScript, esbuild. |
| nvim/ | The Neovim plugin, Lua: filetypes, `rtly lsp`, views, runs and tests. Copies queries/ at build. |
| vim/ | The Vim package: colours, indent, compiler file, and vim-lsp and coc.nvim settings in its help. |
| jetbrains/ | The plugin for JetBrains IDEs. Kotlin on LSP4IJ, checked by the jetbrains workflow. |
| zed/ | The Zed extension, Rust built to wasm: Rattle and AnTT languages, tasks, `rtly lsp` and `rtly mcp`. |
| helix/ | Helix: languages.toml and queries. `go run ./helix/build -out <dir>` writes the folder, copying queries/. |
| emacs/ | `rattle-mode` and `antt-mode`, with `rtly lsp` through Eglot, and views in buffers. |
| sublime/ | The Sublime Text package: LSP plugin and sheets. `go run ./sublime/build` makes the syntaxes from grammar/. |
| more/ | Settings to copy for Kate, Kakoune, Nova, Eclipse and Visual Studio, all not tried. |
| queries/ | Tree-sitter highlights and injections that editors share. zed/languages/ keeps equal copies. |
| grammar/ | Rattle and AnTT grammars, copied. NOTICE names the source commit. Never edit them here. |
| rtly.version | The one pin of the bundled rtly. |
| scripts/ | pack (the packages from a verified rtly) and store (publish a signed release). |
| tests/ | standin, a fake rtly for the tests, and sample projects. |

## Commands

- `make gate` runs every check.
- In `jetbrains/`: `gradle check test verifyPlugin` (Java 21, CI only). The workflow names what it needs first.
- In `vscode/`: `npm test` (no editor, safe anywhere), `npm run e2e` (starts VS Code, CI only).

## Release

1. Set the version in `vscode/package.json` and its lock file on main, and add its `## X.Y.Z` section to `vscode/CHANGELOG.md`, then push the tag `vX.Y.Z`.
2. `release.yml` packs, tests and leaves a draft release with that section as its notes.
3. In an rtly checkout on main, run `go run ./cmd/rootsign release -product editors vX.Y.Z`. It signs and publishes.
4. `publish.yml` sends the files to both stores with OIDC. The Visual Studio Marketplace created the extension on the first such upload.
5. `branches.yml` writes the branches `nvim` and `vim`, which hold only those folders for plugin managers. Never push to them by hand. The Sublime Text package is a file of the release.
6. Open VSX cannot create an extension that way, so its step fails until a first version is there. Upload it once with an access token, register the trusted publisher and run the job again.

## Hard rules

- The extension holds no knowledge and no words about packages. They live in `rtly lsp`.
- Settings and commands start `rattlery.`. `rattle.` and the task type `rattle` belong to other extensions.
- No process is started in an untrusted folder. Nothing is written or asked at start. No telemetry.
- The name, id and publisher are set in `vscode/package.json` only.
- An rtly is packed only from a published release with a good root signature, hash and attestation.
- The stores get only the files of a published release. They are never ahead of GitHub.
- zed/ downloads no program: it finds the user's rtly. Its grammars are pinned by commit in `zed/extension.toml`.
- zed/antt-parser/ is generated, its NOTICE says from what. Never edit it.
- jetbrains/ sets `stats` and `extension` for rtly only after the user said yes to naming the IDE.
- TypeScript stays on 6.0 until typescript-eslint accepts 7.
