local M = {}

local comments = { rattle = "// %s", antt = "-- %s" }

local function select(lang, capture)
  local tree = vim.treesitter.get_parser(0, lang):parse()[1]
  local query = assert(vim.treesitter.query.get(lang, "textobjects"))
  local row = vim.api.nvim_win_get_cursor(0)[1] - 1
  local best, best_size
  for id, node in query:iter_captures(tree:root(), 0) do
    local first, _, last = node:range()
    if query.captures[id] == capture and first <= row and row <= last then
      local size = node:byte_length()
      if not best or size < best_size then
        best, best_size = node, size
      end
    end
  end
  if not best then
    return
  end
  local first, from, last, to = best:range()
  local text = vim.treesitter.get_node_text(best, 0)
  if capture:match("inner$") and text:match("^{") and text:match("}$") then
    from, to = from + 1, to - 1
    if from >= #vim.fn.getline(first + 1) then
      first, from = first + 1, 0
    end
    if vim.fn.getline(last + 1):sub(1, to):match("^%s*$") then
      last = last - 1
      to = #vim.fn.getline(last + 1)
    end
  end
  if vim.fn.mode():match("[vV\22]") then
    vim.cmd("normal! \27")
  end
  vim.api.nvim_win_set_cursor(0, { first + 1, from })
  vim.cmd("normal! v")
  vim.api.nvim_win_set_cursor(0, { last + 1, math.max(to - 1, 0) })
end

function M.setup(lang)
  vim.bo.commentstring = comments[lang]
  if not pcall(vim.treesitter.start, 0, lang) then
    return
  end
  vim.wo[0][0].foldmethod = "expr"
  vim.wo[0][0].foldexpr = "v:lua.vim.treesitter.foldexpr()"
  vim.wo[0][0].foldlevel = 99
  for keys, capture in pairs({
    af = "function.outer",
    ["if"] = "function.inner",
    ac = "contract.outer",
    ic = "contract.inner",
  }) do
    vim.keymap.set({ "x", "o" }, keys, function()
      select(lang, capture)
    end, { buffer = true, desc = capture })
  end
end

return M
