<!-- markdownlint-disable MD033 -- centred header needs inline HTML -->
<h1 align="center">
  <img src=".github/logo.svg" width="72" alt="Rattlery"><br>
  editors
</h1>

<p align="center">Rattle packages and proofs in your editor, from Rattlery.</p>
<p align="center">
  <a href="https://github.com/rattlery/editors/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/rattlery/editors/ci.yml?branch=main&style=flat&label=CI"></a>
  <a href="https://github.com/rattlery/editors/actions/workflows/codeql.yml"><img alt="CodeQL" src="https://img.shields.io/github/actions/workflow/status/rattlery/editors/codeql.yml?branch=main&style=flat&label=CodeQL"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/rattlery/editors"><img alt="OpenSSF Scorecard" src="https://img.shields.io/ossf-scorecard/github.com/rattlery/editors?style=flat&label=OpenSSF%20Scorecard"></a>
  <a href="go.mod"><img alt="Go version" src="https://img.shields.io/github/go-mod/go-version/rattlery/editors?style=flat&logo=go&logoColor=white"></a>
  <a href="LICENSE"><img alt="Licence" src="https://img.shields.io/badge/licence-Apache--2.0-blue?style=flat"></a>
</p>

Rattle editor support built on `rtly lsp`: contracts and proof state of your dependencies, package commands, and
proofs as tasks. The server holds the knowledge, so every editor says the same. Unofficial: not made by Anthropic or
the Rattle Foundation.

Not in the stores yet. Build and install the VS Code extension from a clone, with Node.js 26:

```sh
cd vscode
npm ci
npx vsce package
code --install-extension rattlery-0.1.0.vsix
```

A build from a clone carries no `rtly`: put [rtly](https://github.com/rattlery/rtly) 0.23.0 or newer on your PATH. The
Zed extension in [`zed/`](zed/README.md) needs the same, and so does the plugin for JetBrains IDEs in
[`jetbrains/`](jetbrains/README.md).

From a clone, Neovim 0.11.2 or newer takes [`nvim/`](nvim/doc/rattlery.txt) on its `runtimepath`, and
`:Rattlery grammar` builds the colours. Vim takes [`vim/`](vim/doc/rattlery.txt), whose help file has the settings for
vim-lsp and coc.nvim.

Also for [Helix](helix/README.md), [Emacs](emacs/README.md), [Sublime Text](sublime/README.md) and, not yet tried,
[other editors](more/README.md).

[Docs](https://rattlery.dev) · [rtly](https://github.com/rattlery/rtly) · [Security](.github/SECURITY.md) ·
[Grammar notice](grammar/NOTICE)

## Licence

[Apache-2.0](LICENSE). The grammar in `grammar/` is by the Rattle Foundation contributors and Anthropic, Apache-2.0.
