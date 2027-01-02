# Changelog

## 0.2.0

There is nothing to change after updating. If you use your own rtly, through `rattlery.path` or on a system without a bundled one such as an Intel Mac, update it to 0.25.0 or newer.

Compiler errors, checks, tests and running code need Linux on x86-64, also through WSL or Remote SSH.

### New

- Compiler errors while you type. Set `rattlery.check.on` to `typing`. Mistakes in contracts show when you save, not while you type.
- **Check this function** tries one function by itself. You can cancel it.
- Errors while you type and **Check this function** need a Bazel project in a trusted folder. Very large projects show errors when you save.
- Above a function you may see another answer its contract would also accept, which shows where the contract is too weak. Click it for the details and try your own inputs. This reads simple functions only.
- A Record view. It keeps your checks, shows what changed since the state you accepted and writes a proof report. Run **Rattlery: Protect this file** to be warned when it changes. It can also plant small mistakes to see whether a check catches them (Linux on x86-64).
- Refactorings: extract, inline, move an item, change a signature and its calls, add missing match arms. On Linux on x86-64, in a trusted folder, you can also open what macros expand to.
- **Why is this package here** and **What is outdated**.
- A button on the goals view switches to your unfinished AnTT proofs.
- Set each lint rule to off, hint or warning with `rattlery.lintRules`.
- Snippets for Rattle and AnTT.

### Better

- Hover over a local to see its type, or over a contract rule to read what it says.
- In a trusted folder, `.antt` files get errors, hover and formatting from your installed `antt`.
- `cargo rattle` projects are checked into the goals view.
- `.rt` files are formatted with the Rattle formatter you have installed.
- The status bar says how long the last check or build took.

### Fixed

- A package's message could hold a hidden command link that VS Code showed as a normal link. Such messages are now plain text. Please update.
- Go to definition follows glob imports the way the compiler does.
