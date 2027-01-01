(identifier) @variable
((identifier) @constant
  (#match? @constant "^[A-Z][A-Z0-9_]+$"))
((identifier) @type
  (#match? @type "^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$"))

(type_identifier) @type
(primitive_type) @type.builtin
(field_identifier) @property
(shorthand_field_identifier) @property
(parameter pattern: (identifier) @variable.parameter)
(self) @variable.special
(enum_variant name: (identifier) @variant)

(mod_item name: (identifier) @type)
(const_item name: (identifier) @constant)
(static_item name: (identifier) @constant)

(function_item name: (identifier) @function)
(function_signature_item name: (identifier) @function)
(call_expression function: (identifier) @function)
(call_expression function: (field_expression field: (field_identifier) @function))
(call_expression function: (scoped_identifier name: (identifier) @function))
(generic_function function: (identifier) @function)
(generic_function function: (scoped_identifier name: (identifier) @function))
(macro_definition name: (identifier) @function)
(macro_invocation
  macro: (identifier) @function
  "!" @function)

(label) @label
(lifetime (identifier) @label)
(metavariable) @variable.special

(string_literal) @string
(raw_string_literal) @string
(char_literal) @string
(escape_sequence) @string.escape
(integer_literal) @number
(float_literal) @number
(boolean_literal) @boolean

(line_comment) @comment
(block_comment) @comment
(line_comment (doc_comment)) @comment.doc
(block_comment (doc_comment)) @comment.doc

(attribute_item) @attribute
(inner_attribute_item) @attribute

[
  "as" "async" "await" "break" "const" "continue" "default" "do" "dyn" "else" "enum" "extern" "final"
  "finally" "fn" "for" "gen" "ghost" "if" "impl" "in" "let" "loop" "match" "mod" "move" "pub" "raw" "ref"
  "return" "static" "struct" "trait" "try" "type" "union" "unsafe" "use" "where" "while" "yield"
  "requires" "ensures" "macro_rules!" "prove!"
] @keyword
[
  (contract_verb)
  (crate)
  (super)
  (mutable_specifier)
  (pin_modifier)
  (logic_modifier)
  (level_modifier)
  (asm_modifier)
  (safe_modifier)
] @keyword

(contract_clause name: (identifier) @label)
(ghost_item name: (identifier) @property)

["(" ")" "[" "]" "{" "}"] @punctuation.bracket
(type_arguments ["<" ">"] @punctuation.bracket)
(type_parameters ["<" ">"] @punctuation.bracket)
["," ";" ":" "::" "."] @punctuation.delimiter
["#" "$" "?" "@"] @punctuation.special
["+" "-" "*" "/" "%" "=" "==" "!=" "<" ">" "<=" ">=" "&&" "||" "!" "&" "|" "^" "<<" ">>" "->" "=>"
  "+=" "-=" "*=" "/=" "%=" "&=" "|=" "^=" "<<=" ">>=" ".." "..=" "..."] @operator
