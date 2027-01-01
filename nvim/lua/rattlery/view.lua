local client_of = require("rattlery.client")

local M = {}

M.names = { "project", "packages", "contracts", "promises", "modules", "goals", "publish", "record", "page" }

local marks = vim.api.nvim_create_namespace("rattlery")
local icons = {
  pass = "✓",
  ["pass-filled"] = "✓",
  error = "✗",
  ["circle-large-outline"] = "○",
  history = "~",
}
local open = {}
local pinned = false

local function buffer_of(id)
  for bufnr, view in pairs(open) do
    if view.ask.id == id and vim.api.nvim_buf_is_valid(bufnr) then
      return bufnr, view
    end
  end
end

local function lines_of(value)
  return vim.split(value or "", "\n", { plain = true })
end

local function draw(bufnr)
  local view = open[bufnr]
  local page = view.page
  local lines = { page.title or "" }
  view.rows = {}
  if page.markdown and page.markdown ~= "" then
    table.insert(lines, "")
    vim.list_extend(lines, lines_of(page.markdown))
  end
  local function add(nodes, depth)
    for _, node in ipairs(nodes or {}) do
      local icon = icons[node.icon] or (node.more and "▸" or "·")
      local line = string.rep("  ", depth) .. icon .. " " .. node.label
      if node.detail and node.detail ~= "" then
        line = line .. "  " .. node.detail
      end
      table.insert(lines, (line:gsub("\n", " ")))
      view.rows[#lines] = node
      add(node.children, depth + 1)
    end
  end
  table.insert(lines, "")
  add(page.nodes, 0)
  vim.bo[bufnr].modifiable = true
  vim.api.nvim_buf_set_lines(bufnr, 0, -1, false, lines)
  vim.bo[bufnr].modifiable = false
end

local function ask_page(client, ask, done)
  client:request("rattlery/view", ask, function(err, page)
    if err then
      vim.notify(err.message, vim.log.levels.ERROR)
    elseif page then
      done(page)
    end
  end)
end

local function refresh(bufnr)
  local view = open[bufnr]
  ask_page(view.client, view.ask, function(page)
    if vim.api.nvim_buf_is_valid(bufnr) then
      view.page = page
      draw(bufnr)
    end
  end)
end

function M.mark(bufnr)
  local client = vim.lsp.get_clients({ name = client_of.name, bufnr = bufnr })[1]
  if not client then
    return
  end
  ask_page(client, { id = "goals", node = "marks", uri = vim.uri_from_bufnr(bufnr) }, function(page)
    if not vim.api.nvim_buf_is_valid(bufnr) then
      return
    end
    vim.api.nvim_buf_clear_namespace(bufnr, marks, 0, -1)
    for _, node in ipairs(page.nodes or {}) do
      local line = node.open and node.open.range.start.line
      if line and line < vim.api.nvim_buf_line_count(bufnr) then
        vim.api.nvim_buf_set_extmark(bufnr, marks, line, 0, { sign_text = icons[node.icon] or "·" })
      end
    end
  end)
end

function M.changed(id)
  local bufnr = buffer_of(id)
  if bufnr then
    refresh(bufnr)
  end
  if id == "goals" then
    for _, one in ipairs(vim.api.nvim_list_bufs()) do
      if vim.bo[one].filetype == "rattle" and vim.api.nvim_buf_is_loaded(one) then
        M.mark(one)
      end
    end
  end
end

local function edit_place(place)
  vim.cmd("wincmd p")
  if vim.bo.buftype ~= "" then
    vim.cmd("aboveleft vsplit")
  end
  vim.lsp.util.show_document(place, "utf-16", { focus = true, reuse_win = true })
end

local function show_text(title, text)
  vim.cmd("botright new")
  local bufnr = vim.api.nvim_get_current_buf()
  vim.bo[bufnr].buftype = "nofile"
  vim.bo[bufnr].bufhidden = "wipe"
  vim.api.nvim_buf_set_lines(bufnr, 0, -1, false, vim.list_extend({ title, "" }, lines_of(text)))
  vim.bo[bufnr].modifiable = false
end

local function warn(warnings)
  for _, one in ipairs(warnings or {}) do
    vim.notify(one, vim.log.levels.WARN)
  end
end

local function changes(result)
  local said = {}
  for _, one in ipairs(result.added or {}) do
    table.insert(said, "Added " .. one.name .. " " .. one.version)
  end
  for _, one in ipairs(result.updated or {}) do
    table.insert(said, "Updated " .. one.name .. " " .. one.from .. " to " .. one.to)
  end
  for _, one in ipairs(result.removed or {}) do
    table.insert(said, "Removed " .. one)
  end
  return said
end

local function dry_run(result)
  local lines = { "Nothing was sent.", "", #result.files .. " files, " .. (result.bytes or 0) .. " bytes" }
  for _, one in ipairs(result.files) do
    table.insert(lines, "  " .. one.path .. " (" .. one.size .. " bytes)")
  end
  for _, one in ipairs(result.warnings or {}) do
    table.insert(lines, "Warning: " .. one)
  end
  show_text("Dry run of " .. result.name .. " " .. result.version, table.concat(lines, "\n"))
end

function M.reply(err, result)
  local failed = err or (type(result) == "table" and result.error)
  if failed then
    vim.notify(failed.message, vim.log.levels.ERROR)
  elseif type(result) ~= "table" or next(result) == nil then
    return
  elseif result.lines then
    vim.notify(table.concat(result.lines, "\n"))
  elseif result.text then
    show_text(result.file or "rtly", result.text)
  elseif result.dry_run and result.files then
    dry_run(result)
  elseif result.folder and result.file then
    local start = { line = 0, character = 0 }
    edit_place({ uri = result.file, range = { start = start, ["end"] = start } })
  elseif result.added or result.updated or result.removed then
    vim.notify(table.concat(changes(result), "\n"))
    warn(result.warnings)
  elseif result.code and result.uri then
    vim.notify("Enter " .. result.code .. " at " .. result.uri)
  else
    show_text("rtly", vim.inspect(result))
  end
end

local function request(client, command, args, done)
  client:request("workspace/executeCommand", { command = command, arguments = { args } }, done or M.reply)
end

function M.run(client, act)
  if act.ask and act.ask ~= "" and vim.fn.confirm(act.ask, "&Yes\n&No", 2) ~= 1 then
    return
  end
  local own = vim.lsp.commands[act.command]
  if own then
    own({ title = act.title, command = act.command, arguments = { act.args } }, { client_id = client.id })
  elseif act.command == "rattlery.server.newProject" then
    vim.ui.input({ prompt = "Name: ", default = act.args.name }, function(name)
      if name and name ~= "" then
        request(client, act.command, vim.tbl_extend("force", act.args, { name = name }))
      end
    end)
  elseif act.command == "rattlery.server.login" then
    request(client, act.command, act.args, function(err, result)
      M.reply(err, result)
      if result and result.uri and vim.fn.confirm("Open " .. result.uri .. "?", "&Yes\n&No", 2) == 1 then
        vim.ui.open(result.uri)
        request(client, "rattlery.server.loginOpen", act.args)
      end
    end)
  else
    request(client, act.command, act.args)
  end
end

local function node_here(bufnr)
  return open[bufnr].rows[vim.api.nvim_win_get_cursor(0)[1]]
end

local function expand(bufnr, node)
  local view = open[bufnr]
  ask_page(view.client, vim.tbl_extend("force", view.ask, { node = node.id }), function(page)
    node.children = page.nodes
    draw(bufnr)
  end)
end

local function choose(bufnr, node)
  vim.ui.select(node.acts or {}, {
    prompt = node.label,
    format_item = function(act)
      return act.title
    end,
  }, function(act)
    if act then
      M.run(open[bufnr].client, act)
    end
  end)
end

local function keys(bufnr)
  local function map(key, what, desc)
    vim.keymap.set("n", key, what, { buffer = bufnr, desc = desc, nowait = true })
  end
  local function on_node(what)
    return function()
      local node = node_here(bufnr)
      if node then
        what(node)
      end
    end
  end
  map(
    "<CR>",
    on_node(function(node)
      if node.open then
        edit_place(node.open)
      elseif node.more then
        expand(bufnr, node)
      elseif node.acts and #node.acts == 1 then
        M.run(open[bufnr].client, node.acts[1])
      else
        choose(bufnr, node)
      end
    end),
    "Open"
  )
  map(
    "<Tab>",
    on_node(function(node)
      if node.more then
        expand(bufnr, node)
      end
    end),
    "Show more"
  )
  map(
    "a",
    on_node(function(node)
      choose(bufnr, node)
    end),
    "Actions"
  )
  map(
    "K",
    on_node(function(node)
      if node.tip and node.tip ~= "" then
        vim.lsp.util.open_floating_preview(lines_of(node.tip), "", {})
      end
    end),
    "Details"
  )
  map("p", M.pin, "Pin the goals")
  map("R", function()
    refresh(bufnr)
  end, "Refresh")
  map("q", "<Cmd>close<CR>", "Close")
end

function M.pin()
  pinned = not pinned
  vim.notify(pinned and "Goals pinned." or "Goals follow the cursor.")
end

local function source_uri(client)
  local bufnr = vim.api.nvim_get_current_buf()
  if vim.bo[bufnr].buftype == "" and vim.api.nvim_buf_get_name(bufnr) ~= "" then
    return vim.uri_from_bufnr(bufnr)
  end
  return vim.uri_from_fname(client.config.root_dir or assert(vim.uv.cwd()))
end

local function here(client)
  return vim.lsp.util.make_position_params(0, client.offset_encoding).position
end

function M.show(id, given)
  local client = client_of.get()
  if not client then
    return
  end
  local ask = { id = id, uri = source_uri(client) }
  if id == "goals" and vim.bo.buftype == "" then
    ask.position = here(client)
  end
  ask = vim.tbl_extend("force", ask, given or {})
  local from = vim.api.nvim_get_current_win()
  local bufnr = buffer_of(id)
  if not bufnr then
    bufnr = vim.api.nvim_create_buf(false, true)
    vim.api.nvim_buf_set_name(bufnr, "rattlery://" .. id)
    vim.bo[bufnr].bufhidden = "wipe"
    vim.bo[bufnr].modifiable = false
    open[bufnr] = { ask = ask, client = client, page = {}, rows = {} }
    keys(bufnr)
    vim.api.nvim_create_autocmd("BufWipeout", {
      buffer = bufnr,
      callback = function()
        open[bufnr] = nil
      end,
    })
  end
  open[bufnr].ask, open[bufnr].client = ask, client
  local win = vim.fn.bufwinid(bufnr)
  if win == -1 then
    vim.cmd("botright vsplit")
    win = vim.api.nvim_get_current_win()
    vim.api.nvim_win_set_buf(win, bufnr)
    vim.bo[bufnr].filetype = "rattlery"
    vim.bo[bufnr].syntax = "markdown"
    vim.wo[win][0].wrap = id == "page" or id == "goals"
  end
  vim.api.nvim_set_current_win(id == "goals" and from or win)
  refresh(bufnr)
end

local waiting = assert(vim.uv.new_timer())

function M.follow(bufnr)
  local view_bufnr, view = buffer_of("goals")
  if pinned or not view_bufnr or vim.fn.bufwinid(view_bufnr) == -1 then
    return
  end
  waiting:start(
    150,
    0,
    vim.schedule_wrap(function()
      if vim.api.nvim_get_current_buf() ~= bufnr or not open[view_bufnr] then
        return
      end
      local ask = { id = "goals", uri = vim.uri_from_bufnr(bufnr), position = here(view.client) }
      if not vim.deep_equal(ask, view.ask) then
        view.ask = ask
        refresh(view_bufnr)
      end
    end)
  )
end

return M
