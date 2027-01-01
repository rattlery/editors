# Rattle in Kakoune

Not tried. You need [rtly](https://github.com/rattlery/rtly) in your PATH.

Install [kakoune-lsp](https://github.com/kakoune-lsp/kakoune-lsp), then put this in your `kakrc`.
`rtly editor setup kakoune` writes the same.

```kak
hook global BufCreate .*[.](rt|antt) %{ set-option buffer filetype rattle }
hook global BufSetOption filetype=rattle %{
    set-option buffer lsp_servers %{
        [rtly]
        command = "rtly"
        args = ["lsp"]
        root_globs = ["rtly.toml", "rattlery.json", "antt-project.json", "MODULE.bazel"]
    }
}
```

## Check, build and test

`:make` shows the output, and Enter on an error line opens its place. Put `build` or `test` for `check`.

```kak
set-option global makecmd "rtly check 2>&1 | sed -E 's/^ *--> (.*)$/\1: error:/'"
```

Rattle builds run on x86-64 Linux.
