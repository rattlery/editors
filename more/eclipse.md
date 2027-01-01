# Rattle in Eclipse

Not tried. You need [rtly](https://github.com/rattlery/rtly) in your PATH.

Install LSP4E and TM4E from the Eclipse Marketplace.

1. In Preferences, General, Content Types, add a type under Text for `*.rt` and `*.antt`.
2. In Run, External Tools, External Tools Configurations, add a Program with the location of `rtly`, the argument
   `lsp` and the working directory `${project_loc}`.
3. In Preferences, Language Servers, add a pair: your content type and that program.
4. For colours, in Preferences, TextMate, Grammar, add `rattle.tmLanguage.json` and `antt.tmLanguage.json` from
   [grammar/syntaxes](../grammar/syntaxes).

## Check, build and test

Add one more External Tools program for each, with the argument `check`, `build` or `test`. The output shows in the
Console. Errors there are not links.

Rattle builds run on x86-64 Linux.
