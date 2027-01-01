set nocompatible
let s:repo = $REPO
execute 'set runtimepath^=' . fnameescape($COC) . ',' . fnameescape(s:repo . '/vim')
filetype plugin indent on
syntax on

let s:home = tempname()
call mkdir(s:home, 'p')
let s:help = join(readfile(s:repo . '/vim/doc/rattlery.txt'), "\n")
call writefile(split(matchstr(s:help, '>json\n\zs\_.\{-}\ze\n<'), "\n"), s:home . '/coc-settings.json')
let g:coc_config_home = s:home
let g:coc_data_home = s:home

let s:failed = 0

function! s:say(line) abort
  call writefile([a:line], $OUT, 'a')
endfunction

function! s:check(name, got, want) abort
  if a:got ==# a:want
    call s:say('ok    ' . a:name)
  else
    let s:failed += 1
    call s:say('FAIL  ' . a:name . ': ' . string(a:got) . ' is not ' . string(a:want))
  endif
endfunction

function! s:wait(probe) abort
  for l:turn in range(600)
    if a:probe()
      return
    endif
    sleep 100m
  endfor
endfunction

function! s:running() abort
  if get(g:, 'coc_service_initialized', 0) != 1
    return 0
  endif
  return !empty(filter(CocAction('services'), {_, one -> one.id =~# 'rtly' && one.state ==# 'running'}))
endfunction

function! s:answers() abort
  execute 'edit ' . fnameescape($SEEDS . '/hex/src/all.rt')
  call s:wait({-> s:running()})
  call s:check('coc runs rtly', s:running(), 1)
  call search('encode_with(data, false)', 'w')
  let l:hover = join(CocAction('getHover'), "\n")
  call s:check('hover through coc', matchstr(l:hover, 'encode_with'), 'encode_with')
  let l:used = line('.')
  call CocAction('jumpDefinition')
  call s:wait({-> line('.') != l:used})
  call s:check('definition through coc', matchstr(getline('.'), 'fn encode_with'), 'fn encode_with')
endfunction

function! s:run() abort
  try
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
endfunction

autocmd VimEnter * call timer_start(0, {-> s:run()})
