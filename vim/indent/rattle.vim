if exists('b:did_indent')
  finish
endif
let b:did_indent = 1

setlocal indentexpr=RattleryIndent(v:lnum)
setlocal indentkeys=0{,0},0),0],!^F,o,O,0=requires,0=ensures
let b:undo_indent = 'setlocal indentexpr< indentkeys<'

if exists('*RattleryIndent')
  finish
endif

let s:clause = '^\s*\%(requires\|ensures\|always\|canceled\|panics_only_if\|spec\|total_if\)\>'

function! s:code(lnum) abort
  let text = substitute(getline(a:lnum), '"\%(\\.\|[^"\\]\)*"', '""', 'g')
  return substitute(text, '\s*//.*$', '', '')
endfunction

function! RattleryIndent(lnum) abort
  let before = prevnonblank(a:lnum - 1)
  if before == 0
    return 0
  endif
  let line = getline(a:lnum)
  let head = before
  while head > 1 && getline(head) =~# s:clause
    let head = prevnonblank(head - 1)
  endwhile
  if line =~# s:clause
    return indent(head) + shiftwidth()
  endif
  if line =~# '^\s*{' && head != before
    return indent(head)
  endif
  let indent = indent(before)
  if s:code(before) =~# '[({\[]\s*$'
    let indent += shiftwidth()
  endif
  if line =~# '^\s*[)}\]]'
    let indent -= shiftwidth()
  endif
  return indent
endfunction
