if exists('b:current_syntax')
  finish
endif

syntax keyword rattleKeyword as async await break const continue default do dyn else enum extern final finally
syntax keyword rattleKeyword fn for gen ghost if impl in let loop match mod move pub raw ref return static struct
syntax keyword rattleKeyword trait try type union unsafe use where while yield crate super mut
syntax keyword rattleContract requires ensures always canceled panics_only_if spec total_if
syntax keyword rattleType bool char str f32 f64 u8 u16 u32 u64 u128 usize i8 i16 i32 i64 i128 isize Self
syntax keyword rattleBoolean true false
syntax keyword rattleSelf self
syntax match rattleNumber "\<\d[0-9_]*\%(\.\d[0-9_]*\)\=\%([iuf]\d\+\|[iu]size\)\=\>"
syntax match rattleNumber "\<0[xob]\x[0-9a-fA-F_]*\%([iu]\d\+\|[iu]size\)\=\>"
syntax match rattleTypeName "\<\u\w*\l\w*\>"
syntax match rattleFunction "\<\h\w*\ze\s*("
syntax match rattleMacro "\<\h\w*!"
syntax match rattleChar "b\='\%(\\.[^']*\|[^\\']\)'"
syntax region rattleString start=+[bc]\="+ skip=+\\\\\|\\"+ end=+"+
syntax region rattleString start=+[bc]\=r\z(#*\)"+ end=+"\z1+
syntax region rattleAttribute matchgroup=rattleAttribute start="#!\=\[" end="\]" contains=rattleString,rattleBrackets
syntax region rattleBrackets start="\[" end="\]" transparent contained contains=rattleString,rattleBrackets
syntax match rattleComment "//.*$" contains=@Spell
syntax match rattleDoc "//[/!]\%(/\)\@!.*$" contains=@Spell
syntax region rattleComment start="/\*" end="\*/" contains=rattleComment,@Spell
syntax region rattleAntt matchgroup=rattleDelimiter start="⟦" end="⟧" contains=rattleAntt

highlight default link rattleKeyword Keyword
highlight default link rattleContract Statement
highlight default link rattleType Type
highlight default link rattleTypeName Type
highlight default link rattleBoolean Boolean
highlight default link rattleSelf Identifier
highlight default link rattleNumber Number
highlight default link rattleFunction Function
highlight default link rattleMacro Macro
highlight default link rattleChar Character
highlight default link rattleString String
highlight default link rattleAttribute PreProc
highlight default link rattleComment Comment
highlight default link rattleDoc SpecialComment
highlight default link rattleDelimiter Delimiter
highlight default link rattleAntt Special

let b:current_syntax = 'rattle'
