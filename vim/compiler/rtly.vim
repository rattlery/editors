if exists('current_compiler')
  finish
endif
let current_compiler = 'rtly'

CompilerSet makeprg=rtly\ check
CompilerSet errorformat=%Eerror:\ %m,%Eerror[%*[^]]]:\ %m,%Wwarning:\ %m,%Wwarning[%*[^]]]:\ %m,%Z\ %#-->\ %f:%l:%c
