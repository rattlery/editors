# Rattle in Neovim

Colours, folds and text objects for Rattle and AnTT, and `rtly lsp` through Neovim's own client: hover, definition,
completion, code actions, diagnostics, inlay hints and code lenses. Goals, packages and the other views of rtly open in
a split. Check, build and test fill the quickfix list.

## Set up

You need Neovim 0.11.2 or later and [rtly](https://github.com/rattlery/rtly) in your PATH, and git and a C compiler to
build the colours. The tests run on Linux with rtly 0.24.0.

The plugin also reads `queries/` beside this folder, so keep it inside a clone of the whole repository. With Neovim
alone, clone it:

```sh
git clone https://github.com/rattlery/editors ~/src/rattlery-editors
```

and add this to your `init.lua`:

```lua
vim.opt.runtimepath:prepend(vim.fn.expand("~/src/rattlery-editors/nvim"))
```

With lazy.nvim, clone it the same way and use this spec:

```lua
{ dir = "~/src/rattlery-editors/nvim" }
```

With vim-plug, which clones it for you, add this line and run `:PlugInstall`:

```vim
Plug 'rattlery/editors', { 'rtp': 'nvim' }
```

Then start Neovim and run `:Rattlery grammar` once, and again after an update. If you ran `rtly editor setup nvim`
before, delete the `plugin/rattlery.lua` it wrote into your Neovim config.

## First start

Open a `.rt` file. `:checkhealth rattlery` says what is missing. `:Rattlery packages` shows the packages of the
project, `:Rattlery goals` the goals of the last check, and `:Rattlery check` runs one.

Checks, builds and tests need x86-64 Linux with AVX2 and the Rattle compiler. rtly downloads it only once you have said
yes, so run this once in a terminal, in your project folder:

```sh
rtly toolchain install
```

The **Rattle toolchain** row in `:Rattlery project` does the same and asks first. Without a compiler, `:Rattlery check`
stops and names that command, and saving a file checks nothing. `:Rattlery goals` says why.

## Trust

Neovim asks about a project folder the first time you open it. Allow it only if you trust the code, since rtly then
builds and runs it. `:Rattlery trust` asks again. This plugin keeps its own answer, so `rtly editor trust` changes
nothing here.

## Help

Commands, keys and settings are in [doc/rattlery.txt](doc/rattlery.txt). In Neovim it is `:help rattlery`. If you
added the folder in `init.lua`, run `:helptags ~/src/rattlery-editors/nvim/doc` once.

## Licence

[Apache-2.0](LICENSE).
