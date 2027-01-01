if exists('b:current_syntax')
  finish
endif

syntax iskeyword @,48-57,_,',.,192-255

syntax keyword anttKeyword data record where module mutual deriving use mod pub package unfoldable abbrev axiom
syntax keyword anttKeyword unfold open unfolding ruleset let in do elim as infix infixl infixr instance instances
syntax keyword anttKeyword coe fcoe tcoe hcom com λ
syntax keyword anttType Type
syntax match anttNumber "\<\d[0-9_]*\>"
syntax match anttOperator "[→×↦]"
syntax match anttOperator "\%(^\|\s\)\@<=\%(:\|=\||\|\.\.\)\%(\s\|$\)\@="
syntax match anttName "^\s*\zs[^[:space:]\"(),.;@{}|]\+\ze\s*:\%(\s\|$\)"
syntax match anttHole "?[^[:space:]\"(),.;@{}]*"
syntax match anttHole "{!\|!}"
syntax region anttString start=+"+ skip=+\\\\\|\\"+ end=+"+
syntax match anttComment "\%(^\|[[:space:](),.;{}]\)\@<=--.*$" contains=@Spell
syntax region anttComment start="{-" end="-}" contains=anttComment,@Spell

highlight default link anttKeyword Keyword
highlight default link anttType Type
highlight default link anttNumber Number
highlight default link anttOperator Operator
highlight default link anttName Function
highlight default link anttHole Todo
highlight default link anttString String
highlight default link anttComment Comment

let b:current_syntax = 'antt'
