if exists('b:did_indent')
  finish
endif
let b:did_indent = 1

setlocal indentexpr=RattleryAnttIndent(v:lnum)
let b:undo_indent = 'setlocal indentexpr<'

if exists('*RattleryAnttIndent')
  finish
endif

function! RattleryAnttIndent(lnum) abort
  let before = prevnonblank(a:lnum - 1)
  if before == 0
    return 0
  endif
  if before != a:lnum - 1
    return -1
  endif
  let text = substitute(getline(before), '\s*--.*$', '', '')
  let opens = text =~# '\%(\<where\|\<do\|=\|↦\|→\)\s*$'
  return indent(before) + (opens ? shiftwidth() : 0)
endfunction
