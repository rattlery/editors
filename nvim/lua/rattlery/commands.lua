local client_of = require("rattlery.client")
local run = require("rattlery.run")
local view = require("rattlery.view")

local M = {}

local function add(ctx)
  local client = assert(vim.lsp.get_client_by_id(ctx.client_id))
  local folder = vim.uri_from_fname(client.config.root_dir or assert(vim.uv.cwd()))
  local function ask(command, args, done)
    client:request("workspace/executeCommand", { command = command, arguments = { args } }, done)
  end
  vim.ui.input({ prompt = "Search packages: " }, function(query)
    if not query or query == "" then
      return
    end
    ask("rattlery.server.search", { folder = folder, query = query }, function(err, result)
      if err or not result or result.error then
        view.reply(err, result)
        return
      end
      vim.ui.select(result.packages, {
        prompt = "Add",
        format_item = function(one)
          return one.name .. " " .. (one.latest or "") .. "  " .. (one.description or "")
        end,
      }, function(picked)
        if picked then
          ask("rattlery.server.add", { folder = folder, packages = { picked.name } }, view.reply)
        end
      end)
    end)
  end)
end

local function of(command)
  local args = command.arguments[1]
  return vim.uri_to_fname(args.folder), args.target
end

function M.register()
  local commands = vim.lsp.commands
  commands["rattlery.run"] = function(command)
    run.start(of(command))
  end
  commands["rattlery.build"] = function(command)
    local root, target = of(command)
    run.job("build", root, target)
  end
  commands["rattlery.runTests"] = function(command)
    run.tests(command.arguments[1].target, true)
  end
  commands["rattlery.showGoals"] = function()
    view.show("goals")
  end
  commands["rattlery.openPage"] = function(command)
    view.show("page", command.arguments[1])
  end
  commands["rattlery.addPackage"] = function(_, ctx)
    add(ctx)
  end
  commands["rattlery.copyGoal"] = function(command)
    vim.fn.setreg('"', command.arguments[1])
    pcall(vim.fn.setreg, "+", command.arguments[1])
    vim.notify("Copied.")
  end
  commands["rattlery.pinGoals"] = view.pin
end

local words = {
  check = function(target)
    run.job("check", client_of.root(0), target)
  end,
  build = function(target)
    run.job("build", client_of.root(0), target)
  end,
  run = function(target)
    run.start(client_of.root(0), target)
  end,
  test = function(target)
    run.tests(target, true)
  end,
  tests = function()
    run.tests(nil, false)
  end,
  grammar = function()
    require("rattlery.grammar").build()
    vim.notify("Grammars built.")
  end,
  trust = function()
    local root = client_of.root(0)
    if root then
      local trust = require("rattlery.trust")
      trust.forget(root)
      trust.granted(root)
      client_of.restart(root)
    end
  end,
}

function M.run(args)
  local word, rest = args[1], args[2]
  if words[word] then
    words[word](rest)
  elseif word == "page" and rest then
    view.show("page", { node = rest })
  elseif vim.tbl_contains(view.names, word) then
    view.show(word)
  else
    vim.notify("Rattlery knows no " .. word, vim.log.levels.ERROR)
  end
end

function M.complete(lead)
  local all = vim.list_extend(vim.tbl_keys(words), view.names)
  table.sort(all)
  return vim.tbl_filter(function(word)
    return vim.startswith(word, lead)
  end, all)
end

return M
