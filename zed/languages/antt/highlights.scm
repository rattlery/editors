(name) @variable
(projection) @property
(qualified_name head: (name) @type)

(signature name: (name) @function)
(data_declaration name: (name) @type)
(record_declaration name: (name) @type)
(module_declaration name: (name) @type)
(mod_declaration name: (name) @type)
(ruleset_declaration name: (name) @type)

(keyword) @keyword
(sort) @type.builtin
(sign) @operator
(hole) @label
(numeral) @number
(byte) @string
(text) @string
(comment) @comment
(block_comment) @comment

["(" ")" "[" "]" "{" "}" "⦃" "⦄" "{!" "!}"] @punctuation.bracket
["," ";" "."] @punctuation.delimiter
