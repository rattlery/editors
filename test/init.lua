local root = vim.fs.normalize(debug.getinfo(1, "S").source:sub(2)):match("(.*)/nvim/test/")
vim.g.rattlery_repo = root
vim.opt.runtimepath:prepend(root .. "/nvim")
vim.o.swapfile = false
vim.g.asked = 0
rawset(vim.fn, "confirm", function(message)
  vim.g.asked = vim.g.asked + 1
  vim.g.question = message
  return vim.g.trust_answer or 4
end)
