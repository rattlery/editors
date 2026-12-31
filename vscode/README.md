<!-- The store prints the name above this page. --> <!-- markdownlint-disable-file MD041 -->

In Rattle, a function states what it needs and gives back, and the compiler proves that the code keeps it. Rattlery shows that promise and its proof state where you call it.

![Hover on a call to a hex function: its contract, and that it is proved, also said beside the call](https://github.com/rattlery/editors/raw/HEAD/vscode/media/proof-hover.png)

`requires` says what a function needs and `ensures` says what it gives back. Proved means a compiler checked the code against them. For a package, the hover says who ran that check: Rattlery's re-check, the publisher, or Rattlery when it imported the package.

**Errors, goals, proofs, tests and running code need x86-64 Linux, also through WSL or Remote SSH. The rest works on Windows, Mac and Linux.**

## Start

Run **Rattlery: New project**, or open a folder with an `rtly.toml`. Trust the folder, or you get colours only. Then run **Rattlery: Add package**.

New to proofs? **Rattlery: First steps** goes from an empty folder to a first small proof.

## Contracts and proof state

- **Hover** to read a contract and whether your package version is proved.
- **Beside a call:** proved or not for a package, stated for your own, or no contract. Then the conditions.
- **As you type** a call, see its parameters, `requires` and `ensures`.
- **Before you update**, see which calls lose a promise or must meet a new condition.
- **Before you release**, see which promises you dropped and which version number fits.

## Prove, run and test

The extension can install the compiler and pin its version.

![The Rattlery side bar with project, packages, contracts and goals, next to code with one function that fails on a named value and one open goal](https://github.com/rattlery/editors/raw/HEAD/vscode/media/goals.png)

- Errors on their lines, on save or on demand.
- Open goals, the facts known at each and the values that break them.
- Marks in the margin show what is checked, open or failed.
- Where your `BUILD` file has a target, code lenses run and build `main` and run each test. The Test view lists the tests.

## Write and read

Completion that adds the `use` line, snippets, go to definition, references and callers, rename with a preview, quick fixes and lint. Inlay hints name parameters. Type `\to` and a space for `→`. Syntax highlighting for Rattle and AnTT.

## Packages

![The package page of hex 0.3.4 beside the code that uses it: its licence, the proofs the hub states, its log receipt and a contract](https://github.com/rattlery/editors/raw/HEAD/vscode/media/package-page.png)

- Search by name or by what a contract says, and see the proof state before you add.
- Add, update, remove, audit, verify and vendor. See the dependency tree or an SBOM.
- In `rtly.toml`: completion, newer versions, and fixes for yanked or vulnerable packages.
- Check installed files against the public log. On Linux, prove a package again yourself.

## Publish

See which proofs your package would claim, do a dry run that uploads nothing, and set up GitHub or GitLab CI to prove and publish.

## AI agents

VS Code can offer your agent the rtly MCP server. The agent can then find packages, read contracts and goals, spot dropped promises and add what you need.

## Good to know

With another Rattle extension on, Rattlery leaves the code to it: errors, proof marks, hover, contracts beside calls, completion, navigation and the Run and Test lines. Packages stay with Rattlery. **Rattlery: Use Rattlery for all** takes the rest back.

[rtly](https://github.com/rattlery/rtly), the package manager for the [Rattlery](https://rattlery.dev) registry, is included for Windows (x64, arm64), macOS (Apple silicon) and Linux (x64, arm64). Elsewhere, install rtly 0.24.0 or newer.

The extension sends nothing of its own. The rtly it runs sends the Rattlery registry your searches and lookups, the names and versions of the packages you use, and your own package's name when you compare with your last version. Each request also says the rtly version, your system and its version, the CPU type, the CI service and the command. Editor features also name the editor, its version and the extension's version. With VS Code's telemetry off, requests from the extension say the rtly version but not your system, CI service, command or editor. Searches and package names are still sent. Your code is sent only when you publish. The `rattlery.offline` setting stops these requests. [Privacy](https://rattlery.dev/privacy)

Apache-2.0. Grammar by the Rattle Foundation contributors and Anthropic. Not made by Anthropic or the Rattle Foundation.
