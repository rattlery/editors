local client_of = require("rattlery.client")
local trust = require("rattlery.trust")

local M = {}

-- Vim's compiler file holds the same patterns.
M.errorformat = table.concat({
  "%Drtly: entering %f",
  "%Eerror: %m",
  "%Eerror[%*[^]]]: %m",
  "%Wwarning: %m",
  "%Wwarning[%*[^]]]: %m",
  "%Z%*[ ]--> %f:%l:%c",
}, ",")

local function entries(root, text)
  local lines = vim.split("rtly: entering " .. root .. "\n" .. text, "\n", { plain = true, trimempty = true })
  local items = vim.fn.getqflist({ lines = lines, efm = M.errorformat }).items
  return vim.tbl_filter(function(item)
    return not item.text:match("^rtly: entering ") and (item.valid == 1 or item.text ~= "")
  end, items)
end

local function allowed(root)
  if not root then
    vim.notify("No Rattle project here.", vim.log.levels.ERROR)
    return false
  end
  if not trust.granted(root) then
    vim.notify("This folder is not trusted, so nothing runs. :Rattlery trust asks again.", vim.log.levels.WARN)
    return false
  end
  if not client_of.program() then
    vim.notify(client_of.missing, vim.log.levels.ERROR)
    return false
  end
  return true
end

local function command(job, target)
  local out = { client_of.program(), job }
  if target and target ~= "" then
    if job == "check" or job == "test" then
      vim.list_extend(out, { "--", target })
    else
      vim.list_extend(out, { "--bin", (target:gsub(".*:", "")) })
    end
  end
  return out
end

function M.job(job, root, target)
  if not allowed(root) then
    return
  end
  local title = "rtly " .. job
  vim.notify(title .. " is running.")
  vim.system(
    command(job, target),
    { cwd = root, text = true },
    vim.schedule_wrap(function(done)
      local items = entries(root, (done.stdout or "") .. (done.stderr or ""))
      vim.fn.setqflist({}, " ", { title = title, items = items })
      if done.code == 0 then
        vim.notify(title .. " ended without errors.")
      else
        vim.cmd("botright copen")
      end
    end)
  )
end

function M.start(root, target)
  if not allowed(root) then
    return
  end
  vim.cmd("botright new")
  vim.fn.jobstart(command("run", target), { cwd = root, term = true })
end

local tests = {}

local function named(test)
  return test.name ~= "" and (test.target .. " " .. test.name) or test.target
end

local function list()
  local items = {}
  for _, test in ipairs(tests.list or {}) do
    local state = ({ checked = "pass", failed = "FAIL", notRun = "not run" })[test.state] or test.state
    local took = test.took and (" " .. test.took .. " ms") or ""
    local item = { text = state .. "  " .. named(test) .. took }
    if test.open then
      item.filename = vim.uri_to_fname(test.open.uri)
      item.lnum = test.open.range.start.line + 1
      item.col = test.open.range.start.character + 1
    end
    table.insert(items, item)
    vim.list_extend(items, entries(tests.root, test.output or ""))
  end
  vim.fn.setqflist({}, tests.shown and "r" or " ", { title = "rtly test", items = items })
  tests.shown = true
end

function M.event(done)
  for _, test in ipairs(tests.list or {}) do
    if test.target == done.target and test.name == done.name then
      test.state, test.took, test.output = done.state, done.took, done.output
      list()
    end
  end
end

function M.tests(target, run)
  local client = client_of.get()
  if not client then
    return
  end
  local root = client.config.root_dir or assert(vim.uv.cwd())
  local uri = vim.uri_from_fname(root)
  client:request("rattlery/tests", { uri = uri }, function(err, result)
    if err then
      vim.notify(err.message, vim.log.levels.ERROR)
      return
    end
    tests = { root = root, list = result.tests }
    list()
    vim.cmd("botright copen")
    if not run or not allowed(root) then
      return
    end
    local ask = { uri = uri }
    if target and target ~= "" then
      ask.tests = { { target = target, name = "" } }
    end
    client:request("rattlery/runTests", ask, function(failed)
      if failed then
        vim.notify(failed.message, vim.log.levels.ERROR)
      end
    end)
  end)
end

return M
