<!-- The store prints the name above this page. --> <!-- markdownlint-disable-file MD041 -->

![Hover on hex::encode_lower showing its contract and that it is proved](https://github.com/rattlery/editors/raw/HEAD/vscode/media/proof-hover.png)

For goals and errors in your own code, keep your Rattle language extension.

- In `rtly.toml`: warnings for yanked versions, hints for newer ones, completion of names and versions.
- Search packages by name or contract. Add, update, audit and verify them.
- Check proofs and run tests on x86-64 Linux, WSL or Remote SSH.
- A first-steps guide, and one click to reopen your folder in WSL, a container or over SSH.
- Your editor's AI agent gets the package tools, if you have not set up rtly for it yourself.
- With another Rattle extension on, Rattlery leaves the code to it: errors, marks, hover, navigation and the Run and Test lines. Packages stay. One click takes it back.

## Start

Open your project folder, trust it and run **Rattlery: Add package**. Single files get highlighting only.

[rtly](https://github.com/rattlery/rtly), the package manager for the [Rattlery](https://rattlery.dev) registry, is included for Windows (x64, arm64), macOS (Apple silicon) and Linux (x64, arm64). Elsewhere, install rtly 0.23.0 or newer.

## Privacy and licence

No telemetry of its own. `rtly` sends rattlery.dev your package lookups and searches, its version, your OS, CPU, CI service and command. The `rattlery.offline` setting stops this. With VS Code's telemetry off, the `rtly` this extension starts sends its version only. With it on, `rtly` also names the editor and its version and the extension's version. [Privacy](https://rattlery.dev/privacy)

Apache-2.0. Grammar by the Rattle Foundation. Not affiliated with Anthropic or the Rattle Foundation.
