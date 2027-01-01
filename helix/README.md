# Rattle in Helix

Colours, text objects, indents, and the answers of `rtly lsp`: hover, definition, completion, code actions,
diagnostics and inlay hints. Goals show in hover and diagnostics. Helix has no code lenses and no views.

## Set up

You need Helix 25.07 or later, Go, and [rtly](https://github.com/rattlery/rtly) in your PATH.

From a copy of this repository:

```sh
go run ./helix/build -out ~/.config/helix
hx --grammar fetch
hx --grammar build
hx --health rattle
```

On Windows the folder is `%AppData%\helix`.

An existing `languages.toml` stays as it is: add the content of `helix/languages.toml` to it. Take out a block that
`rtly editor setup` wrote first, since both name the server `rtly`.

## Check, build and test

Rattle builds run on x86-64 Linux.

- `:lsp-workspace-command rattlery.server.check {"folder":"file:///path/to/project"}` checks. Then Space and `d`
  lists the errors, and Enter jumps to one.
- `:sh rtly build` and `:sh rtly test` show their output. Helix does not make that output clickable.

## Settings

Server settings go under `[language-server.rtly.config]`, such as `language = "off"` or `hints = false`.
Folders that you trust with `rtly editor trust` may run builds.
