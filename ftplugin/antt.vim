if exists('b:did_ftplugin')
  finish
endif
let b:did_ftplugin = 1

setlocal commentstring=--\ %s
setlocal comments=s1:{-,mb:\ ,ex:-},:--
setlocal iskeyword=@,48-57,_,',192-255
setlocal expandtab shiftwidth=2 softtabstop=2
compiler rtly

let b:undo_ftplugin = 'setlocal commentstring< comments< iskeyword< expandtab< shiftwidth< softtabstop< makeprg< errorformat<'
