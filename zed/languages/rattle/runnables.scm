((function_item
  name: (identifier) @run)
  (#eq? @run "main")
  (#set! tag rattle-main))

(((attribute_item
  (attribute . (identifier) @_attribute))
  .
  [(attribute_item) (line_comment) (block_comment)]*
  .
  (function_item
    name: (identifier) @run))
  (#eq? @_attribute "test")
  (#set! tag rattle-test))
