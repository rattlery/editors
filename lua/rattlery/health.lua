local client_of = require("rattlery.client")
local grammar = require("rattlery.grammar")

local M = {}

function M.check()
  local health = vim.health
  health.start("Rattlery")
  if vim.fn.has("nvim-0.11.2") == 1 then
    health.ok("Neovim " .. tostring(vim.version()))
  else
    health.error("Neovim 0.11.2 or later is needed.")
  end
  local program = client_of.program()
  if program then
    local done = vim.system({ program, "version" }, { text = true }):wait()
    if done.code == 0 then
      health.ok(vim.trim(done.stdout) .. " at " .. program)
    else
      health.error(program .. " does not run: " .. done.stderr)
    end
  else
    health.error(client_of.missing)
  end
  for lang in pairs(grammar.pins) do
    local parser = vim.api.nvim_get_runtime_file("parser/" .. lang .. ".so", false)[1]
    local query = vim.api.nvim_get_runtime_file("queries/" .. lang .. "/highlights.scm", false)[1]
    local ok, err = pcall(vim.treesitter.language.inspect, lang)
    if parser and query and ok then
      health.ok(lang .. " grammar and colours")
    else
      health.warn(lang .. " has no colours" .. (ok and "" or ": " .. tostring(err)), ":Rattlery grammar")
    end
  end
  if vim.fn.executable("git") == 1 and grammar.compiler() then
    health.ok("git and a C compiler, to build the grammars")
  else
    health.warn("git and a C compiler are needed to build the grammars.")
  end
  local uname = vim.uv.os_uname()
  if uname.sysname == "Linux" and uname.machine == "x86_64" then
    health.ok("x86-64 Linux: checks, builds and tests can run")
  else
    health.info("Checks, builds and tests need x86-64 Linux, such as WSL or SSH.")
  end
end

return M
