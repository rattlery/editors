<!-- The store prints the name above this page. --> <!-- markdownlint-disable-file MD041 -->

See what each Rattle call promises and whether it is proved, and add packages from the Rattlery registry.

In Rattle, `requires` says what a function needs, `ensures` says what it gives back, and proved means the compiler checked the code against them. For a package, the hover says who ran that check: Rattlery, when it re-checked or imported the package, or only the publisher.

![Hover on a call to a hex function: its contract, and that it is proved, also said beside the call](https://github.com/rattlery/editors/raw/HEAD/vscode/media/proof-hover.png)

**Compiler errors, proof checks, goals, tests, running code and anything else that runs the compiler need Linux on x86-64. On Windows, use WSL or Remote SSH. On a Mac, use Remote SSH. The rest works on all three.**

## Start

Press **Install**, or run `ext install rattlery.rattlery` in Quick Open (Ctrl+P).

Run **Rattlery: New project**, or open a folder with an `rtly.toml`. Trust the folder, or you get colours only. Then run **Rattlery: Add package**.

New to proofs? **Rattlery: First steps** goes from an empty folder to a first small proof.

Already use another Rattle extension? It keeps your code, so you won't see these hovers and marks. Packages still work. Run **Rattlery: Use Rattlery for all** to switch.

## Contracts and proof state

- **Hover** to read a contract and whether your package version is proved.
- **Hover a rule** such as `requires` or `ensures` to read it in plain words.
- **Beside each call:** whether a package function is proved, or whether your own states a contract, then its conditions.
- **As you type** a call, see its parameters, `requires` and `ensures`.
- **Before you update**, see which calls lose a promise or must meet a new condition.
- **Before you release**, see which promises you dropped and which version number fits.
- **Above a simple function** you may see a note like "Contract also allows 1 when a = 0, b = 0": your `ensures` is weaker than your code. Click it, then **Try inputs** with your own values.
- **On a local**, hover to see its type.

## Prove, run and test

The extension can install the compiler and pin its version.

![The Rattlery side bar with project, packages, contracts and goals, next to code with one function that fails on a named value and one open goal](https://github.com/rattlery/editors/raw/HEAD/vscode/media/goals.png)

- Errors on their lines, on save or on demand. In a Bazel project code errors also show while you type, if you set `rattlery.check.on` to `typing`.
- **Check this function** tries one function by itself, in a Bazel project.
- Open goals, the facts known at each and the values that break them.
- Marks in the margin show what is checked, open or failed. The status bar says how long the last check or build took.
- `cargo rattle` results show in the same goals view. A button switches it to unfinished AnTT proofs.
- The Record view keeps your checks. Mark your contracts as reviewed and see later what changed. It can also break a copy of your code on purpose to see if a check notices, or write a proof report.
- Where your `BUILD` file has a target, links above `main` build and run it, and links above each test run it. The Test view lists the tests.

## Write and read

- Write with completion that adds the `use` line, snippets, highlighting for Rattle and AnTT, and inlay hints that name parameters. Type `\to` and a space for `→`.
- Move around with go to definition, references and callers, and rename with a preview.
- Refactor and format: extract, inline, move an item or change a signature along with its calls, take quick fixes and lint with your own severity for each rule, and open what the macros expand to. `.rt` files are formatted with the Rattle formatter you have installed. `.antt` files get errors, hover and formatting from your installed `antt`.

## Packages

![The package page of hex 0.3.4 beside the code that uses it: its licence, its proof count, its entry in the public log and a contract](https://github.com/rattlery/editors/raw/HEAD/vscode/media/package-page.png)

- Search by name or by what a contract says, and see the proof state before you add.
- Add, update, remove, audit, verify and vendor. See the dependency tree or an SBOM.
- Ask why a package is in your project and what is outdated.
- In `rtly.toml`: completion, newer versions, and fixes for yanked or vulnerable packages.
- Check installed files against the public log, or prove a package again yourself.

## Publish

See which proofs your package would claim, do a dry run that uploads nothing, and set up GitHub or GitLab CI to prove and publish.

## AI agents

VS Code can offer your agent the rtly MCP server. The agent can then find packages, read contracts and goals, spot dropped promises and add what you need.

## Good to know

[rtly](https://github.com/rattlery/rtly), the package manager for the [Rattlery](https://rattlery.dev) registry, is included for Windows (x64, arm64), macOS (Apple silicon) and Linux (x64, arm64). Elsewhere, such as on an Intel Mac, install rtly 0.24.0 or newer.

## Your data

The extension sends nothing of its own. The rtly it runs talks to the Rattlery registry. [Privacy](https://rattlery.dev/privacy)

- **When:** in the background while a project is open and when you save, and when you act, such as to search, add, compare or publish.
- **What:** searches and lookups, the names and versions of the packages you use, your own package's name, the rtly version, your system and its version, CPU type, CI service, command, editor, extension version and IP address. Signing in tells the registry your GitHub account. Publishing sends your code and makes it public.
- **Use and sharing:** to run the registry, check who may publish, stop abuse and count use. Nothing is sold or given to advertisers. The companies that host and deliver the registry handle it, and GitHub handles sign-in.
- **Kept:** server logs with some request lines for 30 days, without your IP address. The network in front of the registry may keep logs of its own. Account records, activity logs and encrypted backups with no set end date. Publish records for good, in a public log.
- **Where:** the registry runs in Switzerland. Requests and downloads pass a worldwide network, so they can go through any country. Backups are kept in Switzerland and on that network. A check can also download build tools from other sites, which see your IP address.
- **Anonymised:** server logs are not anonymised. Usage totals hold no address and no login.
- **Turning it off:** the `rattlery.offline` setting stops requests to the registry. With VS Code's telemetry off, requests still carry the rtly version, searches and package names, but not your system, CI service, command, editor or extension version.

Apache-2.0. Grammar by the Rattle Foundation contributors and Anthropic. Not made by Anthropic or the Rattle Foundation.
