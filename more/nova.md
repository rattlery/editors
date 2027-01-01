# Rattle in Nova

Not tried. You need [rtly](https://github.com/rattlery/rtly) in your PATH.

Nova takes a language server and colours only from an extension, and there is none for Rattle yet. What you can set
up without one is tasks.

## Check, build and test

In the project settings, add a task of the kind Custom Script for each of `rtly check`, `rtly build` and
`rtly test`. The output shows in the task report. Errors there are not links.

Rattle builds run on x86-64 Linux.
