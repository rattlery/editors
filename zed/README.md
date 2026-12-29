# Rattle Packages and Proofs (Rattlery) for Zed

Starts `rtly lsp` for `rtly.toml` and `.rt` files. The knowledge is in `rtly`, so Zed says what every editor says.
Unofficial: not made by Anthropic or the Rattle Foundation.

## Install

It needs an [rtly](https://github.com/rattlery/rtly) with `lsp`, newer than 0.19, on your PATH. None is released yet, so
the extension cannot start a server today. The installers for rtly are:

```sh
curl -fsSL https://rattlery.dev/install.sh | sh    # Linux and macOS
```

```powershell
irm https://rattlery.dev/install.ps1 | iex
```

Then run `zed: install dev extension` in Zed and choose this folder. It needs [Rust from rustup](https://rustup.rs).

For `.rt` files, also install an extension that provides the language `Rattle`. This one defines no language.

## Settings

All are optional, in Zed's `settings.json`. Turn on inlay hints to see notes on newer versions.

```json
{
  "inlay_hints": { "enabled": true },
  "lsp": {
    "rattlery": {
      "settings": { "offline": true },
      "binary": { "path": "/path/to/rtly" }
    }
  }
}
```

Proofs run in a terminal with `rtly check`, on x86-64 Linux.

## Licence

[Apache-2.0](LICENSE).
