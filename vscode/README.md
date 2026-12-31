<!-- The store prints the name above this page. --> <!-- markdownlint-disable-file MD041 -->

Write Rattle, use packages, and see what each package function promises and whether that is proved.

![Hover on a call to a hex function: its contract, and that it is proved, also said beside the call](https://github.com/rattlery/editors/raw/HEAD/vscode/media/proof-hover.png)

In Rattle, `requires` says what a function needs and `ensures` says what it gives back. Proved means the compiler checked it.

- **Write** with completion, snippets, quick fixes and lint.
- **Find your way** with definitions, references, callers and rename.
- **Trust a call** by the proof state beside it and the contract on hover.
- **Prove** with open goals and the values that break them.
- **Run and test** from the code.
- **Use packages**: search, add, update and audit.
- **Publish** with a dry run and a ready CI workflow.

**Compiler errors, goals, proofs, tests and running code need the Rattle compiler: x86-64 Linux, also through WSL or Remote SSH.** Everything else works on Windows, Mac and Linux.

## Start

1. Run **Rattlery: New project**, or open a folder with an `rtly.toml`.
2. Trust the folder. Without that you get colours only.
3. Run **Rattlery: Add package**.

New to proofs? **Rattlery: First steps** takes you to a small one.

## Contracts and proof state

- **Hover:** the contract of your functions and of packages, and if the package version you use is proved.
- **Beside a call:** proved (by re-check, by the publisher or at import) or not for a package, stated for your own, or no contract. Then the conditions. Hover that text to read a cut line in full.
- **As you type a call:** its parameters, `requires` and `ensures`.
- **What your function rests on:** axioms, unsafe code, open proofs and unproved packages.
- **Before you update a package:** which of your calls lose a promise or must meet a new condition.
- **Before you release your own:** which promises you dropped since your last version, and which version number fits.
- **Warnings:** calls into yanked versions, or ones that failed the registry's re-check.

## Write and read

| To       | You get                                                                            |
| -------- | ---------------------------------------------------------------------------------- |
| Complete | Names, fields, modules, contracts, snippets. Adds the `use` line                   |
| Symbols  | Type `\to` and a space for `→`, or pick one by name                                |
| Go to    | Definition, type, implementations, any symbol, next `todo!()`                      |
| Find     | References, callers and calls                                                      |
| Rename   | Preview, with doubtful places unticked. `mod` lines follow moved files             |
| Fix      | Missing `use`, misspelt names                                                      |
| Lint     | Promises that say nothing, contradicting `requires`, `unsafe`, axioms, open proofs |
| Read     | Colours for Rattle and AnTT, parameter names, outline, keywords explained on hover |
| Fold     | Any block, or all contracts and proofs at once                                     |

## Prove, run and test

These need the compiler. The extension can install it and pin its version.

![The Rattlery side bar with project, packages, contracts and goals, next to code with one function that fails on a named value and one open goal](https://github.com/rattlery/editors/raw/HEAD/vscode/media/goals.png)

- Check on save or on demand, with errors on their lines.
- The Goals view lists open goals, the function at your cursor first. Hover one for the known facts.
- Pin the view to stay on one function. Copy a goal, or a proof template where the compiler offers one.
- Marks in the margin: checked, open, failed, changed since, not checked.
- **Run** and **Build** above `main` and **Test** above each test, where your `BUILD` file has a target for them.
- A test view with times, and tasks.

## Packages

![The package page of hex 0.3.4 beside the code that uses it: its licence, the proofs the hub states, its log receipt and a contract](https://github.com/rattlery/editors/raw/HEAD/vscode/media/package-page.png)

- Search by name, or by what a contract says.
- See the proof state, and what else comes along, before you add.
- Add, remove, update, pin, audit and verify.
- In `rtly.toml`: completion, newer versions, sorting, and fixes for yanked or vulnerable ones.
- For each package you use: readme, contracts, versions, licence and why it is there.
- Check that installed files match the public log. On Linux, prove a package again yourself.
- Dependency tree, bill of materials, vendoring, and an offline setting.

## Publish

- See which proofs your package would claim.
- Do a dry run. Nothing is sent.
- Set up GitHub or GitLab CI to prove and publish, from any machine.

## AI agents

VS Code can offer your agent the rtly MCP server. The agent can then find packages, read contracts and goals, spot dropped promises and add what you need.

## Good to know

With another Rattle extension on, Rattlery leaves errors, hover and navigation to it. One click takes them back.

Click **Rattlery** in the status bar for a menu. In a Rattle file, shortcuts start with `Ctrl+Alt+R` (`Cmd+Alt+R` on Mac), then a letter.

[rtly](https://github.com/rattlery/rtly), the package manager for the [Rattlery](https://rattlery.dev) registry, is included for Windows (x64), macOS (Apple silicon) and Linux (x64, arm64). Elsewhere, install rtly RTLY_VERSION or newer.

No telemetry of its own. `rtly` sends rattlery.dev your package lookups and searches, the names and versions of the packages you use, its version, your OS, CPU, CI service and command. It sends your own package's name when you compare with your last version. It never sends code. The `rattlery.offline` setting stops this. With VS Code's telemetry off, the `rtly` this extension starts sends its version only. With it on, `rtly` also names the editor and its version and the extension's version. [Privacy](https://rattlery.dev/privacy)

Apache-2.0. Grammar by the Rattle Foundation. Not affiliated with Anthropic or the Rattle Foundation.
