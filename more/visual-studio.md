# Rattle in Visual Studio

Not tried. You need [rtly](https://github.com/rattlery/rtly) in your PATH.

Visual Studio takes a language server only from an extension, and there is none for Rattle yet. Colours work from
files alone: copy `rattle.tmLanguage.json` and `antt.tmLanguage.json` from [grammar/syntaxes](../grammar/syntaxes) into
`%userprofile%\.vs\Extensions\rattle\Syntaxes`.

## Check, build and test

Rattle builds run on x86-64 Linux, so on Windows run `rtly check`, `rtly build` and `rtly test` in your CI or on a Linux machine.
