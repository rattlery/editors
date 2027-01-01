# Rattle in Kate

Not tried. You need [rtly](https://github.com/rattlery/rtly) in your PATH.

`rtly editor setup kate` writes what is below for you. Then turn on the LSP Client plugin.

In `kate/lspclient/settings.json`:

```json
{
  "servers": {
    "rattle": {
      "command": ["rtly", "lsp"],
      "highlightingModeRegex": "^Rattle$",
      "rootIndicationFileNames": ["rtly.toml", "rattlery.json", "antt-project.json", "MODULE.bazel"]
    }
  }
}
```

The server entry applies to files that Kate highlights as Rattle. The setup command also writes the small
`org.kde.syntax-highlighting/syntax/rattle.xml` that names them so.

## Check, build and test

Turn on the Build plugin and add a target set with these build commands. The `sed` step puts the place of each error
at the start of its line, so that Kate can make it a link.

```sh
rtly check 2>&1 | sed -E 's/^ *--> (.*)$/\1: error:/'
rtly build 2>&1 | sed -E 's/^ *--> (.*)$/\1: error:/'
rtly test 2>&1 | sed -E 's/^ *--> (.*)$/\1: error:/'
```

Rattle builds run on x86-64 Linux.
