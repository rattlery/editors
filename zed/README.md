# Rattle Packages and Proofs (Rattlery) for Zed

Rattle and AnTT in Zed, with `rtly` behind it. The knowledge is in `rtly`, so Zed says what every editor says.
Unofficial: not made by Anthropic or the Rattle Foundation.

- Highlighting, brackets, indents and outline for `.rt` and `.antt`, with AnTT inside contracts.
- Hover, jump, uses, rename, completion, warnings and goals from `rtly lsp`.
- Help in `rtly.toml`.
- Tasks for `rtly check`, `rtly build` and `rtly test`, with run marks on `main` and on tests.
- The package tools of `rtly mcp` for Zed's agents.

## Install

It needs [rtly](https://github.com/rattlery/rtly) 0.23.0 or newer on your PATH. The installers for rtly are:

```sh
curl -fsSL https://rattlery.dev/install.sh | sh    # Linux and macOS
```

```powershell
irm https://rattlery.dev/install.ps1 | iex
```

Then run `zed: install dev extension` in Zed and choose this folder. It needs [Rust from rustup](https://rustup.rs).

For `rtly.toml`, also install the TOML extension.

## Settings

All are optional, in Zed's `settings.json`. Turn on inlay hints to see notes on newer versions, and semantic tokens
for the colours that `rtly` adds.

```json
{
  "inlay_hints": { "enabled": true },
  "semantic_tokens": "combined",
  "lsp": {
    "rattlery": {
      "settings": { "offline": true },
      "binary": { "path": "/path/to/rtly" }
    }
  },
  "context_servers": {
    "rtly": {
      "command": { "path": "/path/to/rtly", "arguments": ["mcp"] }
    }
  }
}
```

Rattle runs on x86-64 Linux, so that is where proofs run.

## Licence

[Apache-2.0](LICENSE). The grammars are by others: see [NOTICE](NOTICE).
