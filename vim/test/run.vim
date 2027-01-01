" Usage: REPO=... SEEDS=... VIMLSP=... vim -Nu NONE -i NONE -es -S vim/test/run.vim
set nocompatible
let s:repo = $REPO
let &runtimepath = s:repo . '/vim,' . $VIMLSP . ',' . &runtimepath
filetype plugin indent on
syntax on
set noswapfile

let s:failed = 0

function! s:say(line) abort
  call writefile([a:line], '/dev/stdout', 'a')
endfunction

function! s:check(name, got, want) abort
  if a:got ==# a:want
    call s:say('ok    ' . a:name)
  else
    call s:say('FAIL  ' . a:name . ': got ' . string(a:got) . ', want ' . string(a:want))
    let s:failed += 1
  endif
endfunction

function! s:group(line, needle) abort
  let l:col = stridx(getline(a:line), a:needle) + 1
  return synIDattr(synIDtrans(synID(a:line, l:col, 1)), 'name')
endfunction

function! s:like(group) abort
  return synIDattr(synIDtrans(hlID(a:group)), 'name')
endfunction

function! s:run() abort
  execute 'edit ' . fnameescape(s:repo . '/tests/projects/colours/src/lib.rt')
  call s:check('filetype', &filetype, 'rattle')
  let l:want = [
        \ [1, '#!', 'PreProc'], [2, '//', 'Comment'], [3, 'use', 'Statement'], [5, 'pub', 'Statement'],
        \ [5, 'brighter', 'Function'], [5, 'u8', 'Type'], [6, 'ensures', 'Statement'], [9, 'if', 'Statement'],
        \ [12, 'fn', 'Statement'], [15, 'wrapping_add', 'Function'], [19, 'requires', 'Statement'],
        \ [19, '1000000', 'Constant'],
        \ ]
  for [l:line, l:needle, l:group] in l:want
    call s:check('colour of ' . l:needle . ' on line ' . l:line, s:group(l:line, l:needle), s:like(l:group))
  endfor

  let l:before = getline(1, '$')
  normal! gg=G
  call s:check('indent keeps the file as written', getline(1, '$'), l:before)
  edit!

  compiler rtly
  let l:reply = json_decode(join(readfile(s:repo . '/tests/standin/recorded/check.json'), "\n"))
  let l:output = tempname()
  call writefile(split(l:reply, "\n"), l:output)
  execute 'cgetfile ' . fnameescape(l:output)
  let l:first = getqflist()[0]
  call s:check('compiler line', l:first.lnum . ':' . l:first.col . ' ' . l:first.type, '13:1 E')
  call s:check('compiler file', fnamemodify(bufname(l:first.bufnr), ':t'), 'lib.rt')
  call s:check('makeprg', &makeprg, 'rtly check')

  let l:antt = tempname() . '.antt'
  call writefile(['-- a comment', 'data Nat : Type where', '  zero : Nat'], l:antt)
  execute 'edit ' . fnameescape(l:antt)
  call s:check('antt filetype', &filetype, 'antt')
  call s:check('antt comment', s:group(1, '--'), s:like('Comment'))
  call s:check('antt keyword', s:group(2, 'data'), s:like('Statement'))
  call s:check('antt name', s:group(3, 'zero'), s:like('Function'))

  set expandtab shiftwidth=2
  %delete _
  call setline(1, ['module M where', '', 'data Nat : Type where', 'zero : Nat', '', 'abbrev f : Nat', 'f =', 'zero', '', 'abbrev g : Nat'])
  normal! gg=G
  call s:check('antt indent', getline(1, '$'), ['module M where', '', 'data Nat : Type where', '  zero : Nat', '', 'abbrev f : Nat', 'f =', '  zero', '', 'abbrev g : Nat'])
  set nomodified

  let l:coc = matchstr(join(readfile(s:repo . '/vim/doc/rattlery.txt'), "\n"), '>json\n\zs\_.\{-}\ze\n<')
  call s:check('coc settings are JSON', json_decode(l:coc).languageserver.rtly.args, ['lsp'])
endfunction

" The settings for vim-lsp are the ones the help file shows.
function! s:answers() abort
  let l:help = join(readfile(s:repo . '/vim/doc/rattlery.txt'), "\n")
  let g:lsp_log_file = tempname()
  let l:settings = tempname() . '.vim'
  call writefile(split(matchstr(l:help, '>vim\n\zs\_.\{-}\ze\n<'), "\n"), l:settings)
  execute 'source ' . fnameescape(l:settings)
  runtime! plugin/lsp.vim
  call lsp#enable()
  execute 'edit! ' . fnameescape($SEEDS . '/hex/src/all.rt')
  call s:wait({-> lsp#get_server_status('rtly') ==# 'running'})
  call s:check('vim-lsp runs rtly', lsp#get_server_status('rtly'), 'running')
  if lsp#get_server_status('rtly') !=# 'running'
    for l:line in (filereadable(g:lsp_log_file) ? readfile(g:lsp_log_file) : ['no log'])
      call s:say(l:line[:300])
    endfor
  endif
  call search('encode_with(data, false)', 'w')
  let l:used = line('.')
  LspDefinition
  call s:wait({-> line('.') != l:used})
  call s:check('definition through vim-lsp', matchstr(getline('.'), 'fn encode_with'), 'fn encode_with')
endfunction

function! s:wait(probe) abort
  for l:turn in range(200)
    if a:probe()
      return
    endif
    sleep 100m
  endfor
endfunction

try
  call s:run()
  call s:answers()
catch
  call s:say('FAIL  ' . v:exception . ' at ' . v:throwpoint)
  let s:failed += 1
endtry
call s:say(s:failed . ' failed')
if s:failed
  cquit!
endif
qall!
