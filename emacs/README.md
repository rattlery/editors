# Rattle in Emacs

`rattle-mode` for Rattle, `antt-mode` for AnTT, and `rtly lsp` through Eglot: hover, definition, completion, code
actions, diagnostics, inlay hints and colours from the server.

`antt-mode` is in its own file, `antt-mode.el`. It comes with `(require 'rattle-mode)`.

## Set up

You need Emacs 31.1 or later and [rtly](https://github.com/rattlery/rtly) in your PATH. From a copy of this repository:

```elisp
(add-to-list 'load-path "/path/to/editors/emacs")
(require 'rattle-mode)
```

Then run `M-x eglot` in a Rattle file. Take out a block that `rtly editor setup` wrote, since both define
`rattle-mode`.

## Use

| Command | What it does |
| --- | --- |
| `rattle-goals` | The goals at point, in a buffer |
| `rattle-packages` | The packages of the project, in a buffer |
| `rattle-view` | Any other view of rtly |
| `rattle-code-lens` | Run, build or test from a code lens |
| `rattle-check`, `rattle-build`, `rattle-test` | The same from rtly, with errors that you can click |
| `rattle-server-command` | Search, add, update, audit and the rest |

Press `g` in a view to ask again. Rattle builds run on x86-64 Linux.

## Settings

`rattle-server-settings` holds the server settings, such as `(:language "off")`. Folders that you trust with
`rtly editor trust` may run builds.
