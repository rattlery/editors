# Rattle in Vim

Filetypes, colours and indenting for Rattle and AnTT, and `:make` runs `rtly check` into the quickfix list. For hover,
jumps, completion and warnings, add vim-lsp or coc.nvim with the settings in the help file.

## Set up

You need Vim with `filetype plugin indent on` and `syntax on`. The tests run it with Vim 9.1 on Linux. Colours and
indenting work on their own. `:make` and the answers also need [rtly](https://github.com/rattlery/rtly) in your PATH.

On Linux or macOS, copy this folder into a package folder:

```sh
git clone https://github.com/rattlery/editors ~/src/rattlery-editors
mkdir -p ~/.vim/pack/rattlery/start
cp -r ~/src/rattlery-editors/vim ~/.vim/pack/rattlery/start/rattlery
```

On Windows, in PowerShell:

```powershell
git clone https://github.com/rattlery/editors "$HOME\src\rattlery-editors"
New-Item -ItemType Directory -Force "$HOME\vimfiles\pack\rattlery\start"
Copy-Item -Recurse "$HOME\src\rattlery-editors\vim" "$HOME\vimfiles\pack\rattlery\start\rattlery"
```

To update, run `git pull` in the clone, delete the `start/rattlery` folder and copy again.

Or with vim-plug, add this line and run `:PlugInstall`:

```vim
Plug 'rattlery/editors', { 'rtp': 'vim' }
```

## First start

Open a `.rt` file and you have colours. Run `:make` to check the project. It builds the project's code even in a
folder you have not trusted, so run it only on code you trust.

Checks need x86-64 Linux with AVX2 and the Rattle compiler. rtly downloads it only once you have said yes, and `:make`
cannot ask. Run this once in a terminal, in your project folder:

```sh
rtly toolchain install
```

Without it, `:make` stops and names that command.

## Answers and trust

Put the vim-lsp or coc.nvim settings from the help file into your config. If you ran `rtly editor setup vim` before,
delete the `plugin/rattlery.vim` it wrote, since both name the server `rtly`. On Windows, give the full path to
rtly in those settings, or an `rtly.exe` in the folder you opened can start instead.

`rtly lsp` only reads the code until you trust its folder. In a project whose code you trust, run:

```sh
rtly editor trust
```

## Help

The rest is in [doc/rattlery.txt](doc/rattlery.txt). In Vim, run `:helptags ALL` once, then `:help rattlery`. With
vim-plug, `:help rattlery` works after the install.

## Licence

[Apache-2.0](LICENSE).
