# Rattlery for JetBrains IDEs

Rattle packages and proofs in IntelliJ-based IDEs, free ones included, from 2025.3 on.

It needs [rtly](https://rattlery.dev/getting-started), and offers to install it. Proofs run on x86-64 Linux only.
The plugin is built on [LSP4IJ](https://github.com/redhat-developer/lsp4ij).

Build it with Gradle and Java 21, from this folder:

```sh
go build -o build/standin/rtly ../tests/standin
gradle test buildPlugin
```
