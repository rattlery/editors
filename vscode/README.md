# Rattle Packages and Proofs (Rattlery)

Rattle packages in VS Code: what each call promises, whether it is proved, and which versions are withdrawn.
Highlighting included. From [Rattlery](https://rattlery.dev). Unofficial: not made by Anthropic or the Rattle
Foundation.

## Start

1. Install the extension. Until it is in your editor's store, build it as the
   [repository page](https://github.com/rattlery/editors) says.
2. Open your project folder and trust it. No `rtly.toml` yet? Run **Rattlery: Add package** from the command palette.
   A single `.rt` file gets highlighting straight away.

Everything below except highlighting uses [rtly](https://github.com/rattlery/rtly). The store packages for Linux (x64,
arm64), macOS (Apple silicon) and Windows (x64) carry it. Elsewhere, or in a build from a clone, put rtly 0.23.0 or
newer on PATH or set `rattlery.path`.

## See what a call promises

- `.rt` files: hover over a call into a package to see its signature, what it requires and ensures, and whether it is proved.

![Hover on a call, showing its contract and that it is proved](https://github.com/rattlery/editors/raw/HEAD/vscode/media/proof-hover.png)

## Know what you depend on

- `rtly.toml`: warnings for a withdrawn (yanked) version and hints for newer ones. Hover for the proof state, the
  licence and the package page.

![Warning and hover on a withdrawn version in rtly.toml](https://github.com/rattlery/editors/raw/HEAD/vscode/media/withdrawn-version.png)

## Everything else

- Syntax highlighting for Rattle and AnTT, from the grammar of the Rattle Foundation (Apache-2.0).
- Completion of package names and versions, and quick fixes.
- Add, remove, update, search, audit, fetch and verify packages from the command palette.
- Check proofs and run tests as tasks, on x86-64 Linux, WSL or Remote SSH.

## With the other Rattle extensions

Goals and errors in your own `.rt` code are not part of this one.
[Rattle and AnTT](https://marketplace.visualstudio.com/items?itemName=RattleFoundation.rattle) and
[Rattle Language Support](https://marketplace.visualstudio.com/items?itemName=ohernandezdev.rattle-language-support)
cover those. This extension's commands start with `rattlery`, so they take no command name from either.

## What is sent

The extension has no telemetry of its own. Its `rtly` asks rattlery.dev about your dependencies and what you search
for. Like other `rtly` commands, each request names the version, your system, CPU, CI service and command. Set
`DO_NOT_TRACK=1` to send the version only, or turn on `rattlery.offline` to ask nothing.
[Privacy](https://rattlery.dev/privacy).

It starts its tools only in folders you trust.

## Help

[Report a problem](https://github.com/rattlery/editors/issues).
