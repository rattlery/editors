<!-- The store prints the name above this page. --> <!-- markdownlint-disable-file MD041 -->

Highlighting, completion, hover, lint, rename, goals and proof state, tests, builds and packages for Rattle.

In Rattle, a function states what it needs and gives back, and the compiler proves that the code keeps it. Rattlery shows that promise and its proof state where you call it.

![Hover on a call to a hex function: its contract, and that it is proved, also said beside the call](https://github.com/rattlery/editors/raw/HEAD/vscode/media/proof-hover.png)

`requires` says what a function needs and `ensures` says what it gives back. Proved means a compiler checked the code against them. For a package, the hover says who ran that check: Rattlery's re-check, the publisher, or Rattlery when it imported the package.

**Errors, goals, proofs, tests and running code need x86-64 Linux, also through WSL or Remote SSH. The rest works on Windows, Mac and Linux.**

## Start

Install it from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=rattlery.rattlery) or [with one click](https://vscode.dev/redirect?url=vscode:extension/rattlery.rattlery), or run `ext install rattlery.rattlery` in Quick Open (Ctrl+P).

Run **Rattlery: New project**, or open a folder with an `rtly.toml`. Trust the folder, or you get colours only. Then run **Rattlery: Add package**.

New to proofs? **Rattlery: First steps** goes from an empty folder to a first small proof.

## Contracts and proof state

- **Hover** to read a contract and whether your package version is proved.
- **Hover a rule** such as `requires` or `ensures` to read it in plain words.
- **Beside a call:** proved or not for a package, stated for your own, or no contract. Then the conditions.
- **As you type** a call, see its parameters, `requires` and `ensures`.
- **Before you update**, see which calls lose a promise or must meet a new condition.
- **Before you release**, see which promises you dropped and which version number fits.
- **Above a function**, see one other answer its contract would also accept, if one turns up. Click it, then **Try inputs** with your own values. This reads simple functions only.
- **On a local**, hover to see its type.

## Prove, run and test

The extension can install the compiler and pin its version.

![The Rattlery side bar with project, packages, contracts and goals, next to code with one function that fails on a named value and one open goal](https://github.com/rattlery/editors/raw/HEAD/vscode/media/goals.png)

- Errors on their lines, on save or on demand. In a Bazel project also while you type, if you set `rattlery.check.on` to `typing`.
- **Check this function** tries one function by itself, in a Bazel project.
- Open goals, the facts known at each and the values that break them. One button lists the unfinished AnTT proofs instead.
- Marks in the margin show what is checked, open or failed. The status bar says how long the last check or build took.
- Projects for `cargo rattle` are checked into the same goals view.
- The Record view keeps your checks. Accept a state as reviewed and see what changed since, plant small mistakes to find out whether a check catches them, or write a proof report.
- Where your `BUILD` file has a target, code lenses run and build `main` and run each test. The Test view lists the tests.

## Write and read

Completion that adds the `use` line, snippets, go to definition, references and callers, rename with a preview, quick fixes and lint, with your own severity for each rule. Refactorings extract, inline, move an item or change a signature along with its calls, and you can open what the macros expand to. Formatting uses the Rattle formatter you have installed. In `.antt` files you get what `antt` says. Inlay hints name parameters. Type `\to` and a space for `→`. Syntax highlighting for Rattle and AnTT.

## Packages

![The package page of hex 0.3.4 beside the code that uses it: its licence, the proofs the hub states, its log receipt and a contract](https://github.com/rattlery/editors/raw/HEAD/vscode/media/package-page.png)

- Search by name or by what a contract says, and see the proof state before you add.
- Add, update, remove, audit, verify and vendor. See the dependency tree or an SBOM.
- Ask why a package is in your project and what is outdated.
- In `rtly.toml`: completion, newer versions, and fixes for yanked or vulnerable packages.
- Check installed files against the public log. On Linux, prove a package again yourself.

## Publish

See which proofs your package would claim, do a dry run that uploads nothing, and set up GitHub or GitLab CI to prove and publish.

## AI agents

VS Code can offer your agent the rtly MCP server. The agent can then find packages, read contracts and goals, spot dropped promises and add what you need.

## Good to know

With another Rattle extension on, Rattlery leaves the code to it: errors, proof marks, hover, contracts beside calls, completion, navigation and the Run and Test lines. Packages stay with Rattlery. **Rattlery: Use Rattlery for all** takes the rest back.

[rtly](https://github.com/rattlery/rtly), the package manager for the [Rattlery](https://rattlery.dev) registry, is included for Windows (x64, arm64), macOS (Apple silicon) and Linux (x64, arm64). Elsewhere, install rtly 0.24.0 or newer.

## Your data

The extension sends nothing of its own. The rtly it runs talks to the Rattlery registry. [Privacy](https://rattlery.dev/privacy)

- **When:** in the background while a project is open and when you save, and when you act, such as to search, add, compare or publish.
- **What:** searches and lookups, the names and versions of the packages you use, your own package's name, the rtly version, your system and its version, CPU type, CI service, command, editor, extension version and IP address. Signing in tells the registry your GitHub account. Publishing sends your code and makes it public.
- **Use and sharing:** to run the registry, check who may publish, stop abuse and count use. Nothing is sold or given to advertisers. The companies that host and deliver the registry handle it, and GitHub handles sign-in.
- **Kept:** server logs with some request lines for 30 days, without your IP address. The network in front of the registry may keep logs of its own. Account records, activity logs and encrypted backups with no set end date. Publish records for good, in a public log.
- **Where:** the registry runs in Switzerland. Requests and downloads pass a worldwide network, so they can go through any country. Backups are kept in Switzerland and on that network. A check can also download build tools from other sites, which see your IP address.
- **Anonymised:** server logs are not. Usage totals hold no address or login.
- **Turning it off:** the `rattlery.offline` setting stops requests to the registry. With VS Code's telemetry off, they say the rtly version but not your system, CI service, command or editor. Searches and package names are still sent.

Apache-2.0. Grammar by the Rattle Foundation contributors and Anthropic. Not made by Anthropic or the Rattle Foundation.
