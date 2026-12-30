# Rattle Packages and Proofs (Rattlery)

[Rattlery](https://rattlery.dev) is a package registry for Rattle. See each package's contract and proof status as you
code.

## See what a call promises

- `.rt` files: hover over a call into a package to see its signature, what it requires and ensures, and whether it is proved.

![Hover on a call, showing its contract and that it is proved](https://github.com/rattlery/editors/raw/HEAD/vscode/media/proof-hover.png)

## Start

1. Install the extension.
2. Open your project folder and trust it. No `rtly.toml` yet? Run **Rattlery: Add package** from the command palette.
   A single `.rt` file gets highlighting straight away.

[rtly](https://github.com/rattlery/rtly), Rattlery's package manager, is included for Linux (x64, arm64), macOS (Apple
silicon) and Windows (x64). Elsewhere, install rtly 0.23.0 or newer.

## Know what you depend on

- `rtly.toml`: warnings for a withdrawn (yanked) version and hints for newer ones. Hover for the proof state, the
  licence and the package page.

![Warning and hover on a withdrawn version in rtly.toml](https://github.com/rattlery/editors/raw/HEAD/vscode/media/withdrawn-version.png)

## Everything else

- Syntax highlighting for Rattle and AnTT, from the grammar of the Rattle Foundation (Apache-2.0).
- Completion of package names and versions, and quick fixes.
- Search packages by name or by contract. Add, remove, update, audit, fetch and verify them from the command palette.
- Check proofs and run tests as tasks, on x86-64 Linux, WSL or Remote SSH.

## With the other Rattle extensions

Use it next to your Rattle language extension for goals and errors in your own code.

## What is sent

The extension has no telemetry of its own. Its `rtly` asks rattlery.dev about your dependencies and what you search
for. Like other `rtly` commands, each request names your rtly version, your system, CPU, CI service and command. Set
`DO_NOT_TRACK=1` to send only your rtly version, or turn on `rattlery.offline` to ask nothing.
[Privacy](https://rattlery.dev/privacy).

It runs rtly only in folders you trust.

## Help

[Report a problem](https://github.com/rattlery/editors/issues).

Rattlery is independent, not affiliated with Anthropic or the Rattle Foundation.
