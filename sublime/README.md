# Rattle in Sublime Text

Colours for Rattle and AnTT, `rtly lsp` through the [LSP](https://packagecontrol.io/packages/LSP) package, goals and
packages in a sheet, and check, build and test with errors that you can click.

## Set up

You need Sublime Text 4, the LSP package and [rtly](https://github.com/rattlery/rtly) in your PATH. In the command
palette, run "Package Control: Add Repository" and paste this address:

```text
https://raw.githubusercontent.com/rattlery/editors/main/sublime/repository.json
```

Then run "Package Control: Install Package" and pick Rattlery. Package Control takes the package from the newest release
and keeps it up to date.

To build it from a copy of this repository instead, you need Go. Write it into your Packages folder (Preferences, Browse
Packages), under the name `Rattlery`:

```sh
go run ./sublime/build -out "<Packages folder>/Rattlery"
```

Take out the `rtly` client and `Rattle.sublime-syntax` that `rtly editor setup` wrote into `Packages/User`.

## Use

The command palette has the Rattlery entries: goals, packages, the other views, search, add, audit and the rest.
Tools, Build runs `rtly check`, `build` or `test`. Then F4 goes to the next error. LSP runs code lenses, and shows
server colours once you set `semantic_highlighting` in its settings.

Rattle builds run on x86-64 Linux. Folders that you trust with `rtly editor trust` may run builds.
