<!-- markdownlint-disable MD033 -- centred header needs inline HTML -->
<h1 align="center">
  <img src=".github/logo.svg" width="72" alt="Rattlery"><br>
  editors
</h1>

<p align="center">Rattle packages and proofs in your editor, from Rattlery.</p>
<p align="center">
  <a href="https://github.com/rattlery/editors/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/rattlery/editors/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Licence" src="https://img.shields.io/badge/licence-Apache--2.0-blue"></a>
  <a href="https://rattlery.dev"><img alt="Site" src="https://img.shields.io/badge/site-rattlery.dev-green"></a>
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

No released `rtly` has `lsp` yet, so today this gives you highlighting only. The same holds for the Zed extension in
[`zed/`](zed/README.md).

[Docs](https://rattlery.dev) · [rtly](https://github.com/rattlery/rtly) · [Security](.github/SECURITY.md) ·
[Grammar notice](grammar/NOTICE)

## Licence

[Apache-2.0](LICENSE). The grammar in `grammar/` is by the Rattle Foundation contributors and Anthropic, Apache-2.0.
