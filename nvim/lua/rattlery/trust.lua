local M = {}

local answers = {}

local function ask(root)
  local own = rawget(vim.fn, "confirm")
  local confirm = vim.fn.confirm
  rawset(vim.fn, "confirm", function(message, ...)
    return confirm("Rattlery: trusting lets rtly build and run the code in this folder.\n" .. message, ...)
  end)
  local ok, said = pcall(vim.secure.read, root)
  rawset(vim.fn, "confirm", own)
  return ok and said == true
end

function M.granted(root)
  if not root then
    return false
  end
  if answers[root] == nil then
    answers[root] = ask(root)
  end
  return answers[root]
end

function M.forget(root)
  answers[root] = nil
  vim.secure.trust({ action = "remove", path = root })
end

return M
