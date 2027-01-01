local repo = vim.g.rattlery_repo
local phase = assert(vim.env.PHASE)
local work = vim.fn.tempname()
local failed = 0
local client

local function check(name, body)
  local ok, err = xpcall(body, debug.traceback)
  print((ok and "ok    " or "FAIL  ") .. name .. (ok and "" or "\n" .. err) .. "\n")
  failed = failed + (ok and 0 or 1)
end

local function wait(what, probe)
  local found
  assert(
    vim.wait(20000, function()
      found = probe()
      return found and true
    end, 50),
    "never saw " .. what
  )
  return found
end

local function copy(from, name)
  local to = work .. "/" .. name
  vim.fn.mkdir(work, "p")
  local done = vim.system({ "cp", "-R", from, to }):wait()
  assert(done.code == 0, done.stderr)
  return vim.uv.fs_realpath(to)
end

local function text(bufnr)
  return table.concat(vim.api.nvim_buf_get_lines(bufnr or 0, 0, -1, false), "\n")
end

local function at(needle, offset)
  vim.api.nvim_win_set_cursor(0, { 1, 0 })
  local found = vim.fn.searchpos("\\V" .. needle, "cW")
  assert(found[1] > 0, needle .. " is not in the buffer")
  vim.api.nvim_win_set_cursor(0, { found[1], found[2] - 1 + (offset or 0) })
  return found[1]
end

local function view(id)
  for _, bufnr in ipairs(vim.api.nvim_list_bufs()) do
    if vim.api.nvim_buf_get_name(bufnr):match("rattlery://" .. id .. "$") then
      return bufnr
    end
  end
end

local function shows(id, needle)
  local ok = pcall(wait, needle, function()
    local bufnr = view(id)
    return bufnr and text(bufnr):find(needle, 1, true)
  end)
  assert(ok, "never saw " .. needle .. " in the " .. id .. " view:\n" .. (view(id) and text(view(id)) or "no view"))
end

local function open(file)
  vim.cmd("edit " .. vim.fn.fnameescape(file))
  client = wait("a running rtly", function()
    local one = vim.lsp.get_clients({ name = "rtly", bufnr = 0 })[1]
    return one and one.initialized and one
  end)
end

local function request(method, extra)
  local params = vim.lsp.util.make_position_params(0, client.offset_encoding)
  local reply = assert(client:request_sync(method, vim.tbl_extend("force", params, extra or {}), 20000, 0))
  assert(not reply.err, vim.inspect(reply.err))
  return reply.result
end

if phase == "standin" then
  local project, source

  check("the grammars build and their pins are the ones Zed uses", function()
    local grammar = require("rattlery.grammar")
    grammar.build()
    local toml = table.concat(vim.fn.readfile(repo .. "/zed/extension.toml"), "\n")
    for lang, pin in pairs(grammar.pins) do
      assert(toml:find(pin.rev, 1, true), lang .. " differs from zed/extension.toml")
      assert(vim.treesitter.language.add(lang), lang)
    end
  end)

  project = copy(repo .. "/tests/projects/hex", "hex")
  source = project .. "/src/lib.rt"

  check("trust is asked once per folder and handed to rtly", function()
    open(source)
    assert(vim.g.asked == 1, "asked " .. vim.g.asked .. " times")
    assert(vim.g.question:find("trusting lets rtly build and run", 1, true), vim.g.question)
    assert(client.config.init_options.trusted == true)
    vim.cmd("edit " .. project .. "/rtly.toml")
    vim.cmd("edit " .. source)
    assert(vim.g.asked == 1, "asked " .. vim.g.asked .. " times")
  end)

  check("colours from the grammar, also inside a contract", function()
    assert(vim.bo.filetype == "rattle")
    vim.treesitter.get_parser():parse(true)
    local row = at("pub fn triangle", 4) - 1
    local names = vim.tbl_map(function(one)
      return one.capture
    end, vim.treesitter.get_captures_at_pos(0, row, 4))
    assert(#names > 0 and table.concat(names, " "):find("keyword"), vim.inspect(names))
    local inside = at("result * 2 ==", 0) - 1
    local langs = vim.tbl_map(function(one)
      return one.lang
    end, vim.treesitter.get_captures_at_pos(0, inside, vim.fn.col(".") + 6))
    assert(vim.tbl_contains(langs, "antt"), vim.inspect(langs))
  end)

  check("folds", function()
    vim.cmd("normal! zx")
    local row = at("(n as u64)")
    wait("a fold in triangle", function()
      return vim.fn.foldlevel(row) > 0
    end)
    assert(vim.fn.foldlevel(1) == 0)
  end)

  check("text objects for functions and contracts", function()
    local function yank(keys, needle)
      at(needle)
      vim.fn.setreg('"', "")
      vim.cmd("normal y" .. keys)
      return vim.fn.getreg('"')
    end
    local outer = yank("af", "(n as u64)")
    assert(outer:find("^pub fn triangle") and outer:find("}$"), outer)
    local inner = yank("if", "(n as u64)")
    assert(inner:find("(n as u64)", 1, true) and not inner:find("pub fn"), inner)
    local whole = yank("ac", "result * 2 ==")
    assert(whole:find("^ensures"), whole)
    local body = yank("ic", "result * 2 ==")
    assert(body:find("result * 2", 1, true) and not body:find("ensures") and not body:find("{"), body)
  end)

  check("warnings", function()
    wait("the open goals", function()
      return #vim.diagnostic.get(0, { severity = vim.diagnostic.severity.WARN }) == 2
    end)
  end)

  check("hints and lenses", function()
    wait("the hints", function()
      return #vim.lsp.inlay_hint.get({ bufnr = 0 }) > 0
    end)
    local lenses = request("textDocument/codeLens", { textDocument = { uri = vim.uri_from_bufnr(0) } })
    assert(#lenses > 0)
    wait("lenses kept by Neovim", function()
      local ok, got = pcall(vim.lsp.codelens.get, vim.lsp.codelens.enable and { bufnr = 0 } or 0)
      return ok and #got > 0
    end)
  end)

  check("the goals view follows the cursor and pins", function()
    local window = vim.api.nvim_get_current_win()
    at("pub fn twice", 7)
    vim.cmd("Rattlery goals")
    assert(vim.api.nvim_get_current_win() == window)
    shows("goals", "twice fails: n + n")
    local function asked()
      return vim.api.nvim_win_get_cursor(0)[1]
    end
    local sent = {}
    local original = client.request
    client.request = function(self, method, params, ...)
      if method == "rattlery/view" and params.position then
        table.insert(sent, params.position.line)
      end
      return original(self, method, params, ...)
    end
    at("pub fn triangle", 7)
    vim.api.nvim_exec_autocmds("CursorMoved", { buffer = 0 })
    wait("a question for the new line", function()
      return sent[#sent] == asked() - 1
    end)
    require("rattlery.view").pin()
    local before = #sent
    at("pub fn clamp", 7)
    vim.api.nvim_exec_autocmds("CursorMoved", { buffer = 0 })
    vim.wait(600)
    assert(#sent == before, "a pinned view still asks")
    client.request = original
  end)

  check("packages and contracts are lists with keys", function()
    vim.cmd("Rattlery packages")
    shows("packages", "hex")
    shows("packages", "1.2.0")
    for _, key in ipairs({ "<CR>", "a", "R", "q" }) do
      assert(vim.fn.maparg(key, "n", false, true).buffer == 1, key)
    end
    vim.cmd("normal q")
    vim.cmd("Rattlery contracts")
    shows("contracts", "triangle")
    vim.fn.search("triangle")
    vim.cmd([[execute "normal \<CR>"]])
    wait("the source", function()
      return vim.api.nvim_buf_get_name(0):match("lib%.rt$") and vim.api.nvim_win_get_cursor(0)[1] > 1
    end)
  end)

  check("check puts its errors in quickfix", function()
    vim.cmd("only")
    vim.cmd("edit " .. source)
    vim.cmd("Rattlery check")
    local items = wait("quickfix entries", function()
      local got = vim.fn.getqflist()
      return #got > 0 and got
    end)
    assert(items[1].lnum == 13 and items[1].col == 1 and items[1].type == "E", vim.inspect(items))
    assert(vim.api.nvim_buf_get_name(items[1].bufnr) == source, vim.api.nvim_buf_get_name(items[1].bufnr))
    assert(items[1].text:find("triangle"), items[1].text)
  end)

  check("build runs rtly for the project or for one program", function()
    vim.cmd("only")
    vim.cmd("edit " .. source)
    local runs = vim.fs.dirname(require("rattlery.client").program()) .. "/runs"
    local function ran(line)
      wait("rtly " .. line, function()
        return table.concat(vim.fn.readfile(runs), "\n"):find('"method":"' .. line .. '"', 1, true)
      end)
    end
    vim.cmd("Rattlery build")
    ran("build")
    vim.cmd("Rattlery build //:hex")
    ran("build --bin hex")
    vim.cmd("cclose")
  end)

  check("tests are listed and run", function()
    vim.cmd("only")
    vim.cmd("edit " .. source)
    vim.cmd("Rattlery tests")
    wait("the test list", function()
      return vim.fn.getqflist({ title = true }).title == "rtly test"
        and vim.fn.getqflist()[1].text:find("not run", 1, true)
    end)
    vim.cmd("Rattlery test")
    wait("a result", function()
      return vim.iter(vim.fn.getqflist()):any(function(item)
        return item.text:find("FAIL  //:letters_test", 1, true)
      end)
    end)
  end)

  check("an untrusted folder builds and runs nothing", function()
    vim.cmd("only")
    vim.g.trust_answer = 1
    local other = copy(repo .. "/tests/projects/hex", "untrusted")
    vim.fn.setqflist({}, "f")
    open(other .. "/src/lib.rt")
    assert(client.config.init_options.trusted == false)
    vim.cmd("Rattlery check")
    vim.wait(1000)
    assert(#vim.fn.getqflist() == 0)
    vim.g.trust_answer = nil
  end)

  check("checkhealth", function()
    vim.cmd("checkhealth rattlery")
    local report = ""
    vim.wait(20000, function()
      report = text()
      return report:find("x86-64", 1, true) ~= nil
    end, 50)
    assert(report:find("rtly 0", 1, true) and report:find("rattle grammar and colours", 1, true), report)
    assert(not report:find("ERROR"), report)
  end)
else
  local seeds = copy(assert(vim.env.SEEDS), "seeds")

  check("definition, hover, uses, rename, completion and hints on a seed", function()
    open(seeds .. "/hex/src/all.rt")
    local used = at("encode_with(data, false)")
    vim.lsp.buf.definition()
    wait("the definition", function()
      return vim.api.nvim_win_get_cursor(0)[1] ~= used
    end)
    assert(vim.api.nvim_get_current_line():find("fn encode_with", 1, true), vim.api.nvim_get_current_line())

    at("encode_with(data, false)")
    local hover = request("textDocument/hover")
    assert(vim.inspect(hover):find("encode_with", 1, true), vim.inspect(hover))
    local uses = request("textDocument/references", { context = { includeDeclaration = true } })
    assert(#uses >= 2, vim.inspect(uses))

    at("encode_with(data, false)", 6)
    local completion
    local offered = vim.wait(20000, function()
      completion = request("textDocument/completion")
      return vim.inspect(completion):find("encode_with", 1, true) ~= nil
    end, 500)
    assert(offered, vim.inspect(completion):sub(1, 1500))
    assert(vim.bo.omnifunc ~= "", "no omnifunc")

    assert(client:supports_method("textDocument/inlayHint"))
    assert(vim.lsp.inlay_hint.is_enabled({ bufnr = 0 }))

    at("encode_with(data, false)")
    vim.lsp.buf.rename("encode_all")
    wait("the new name", function()
      return text():find("fn encode_all", 1, true) and text():find("encode_all(data, false)", 1, true)
    end)
    vim.cmd("edit!")
  end)

  check("the packages view of a real project", function()
    local project = copy(repo .. "/tests/projects/hex", "hex")
    open(project .. "/src/lib.rt")
    vim.cmd("Rattlery packages")
    shows("packages", "All packages")
  end)
end

print(failed .. " failed\n")
vim.cmd(failed == 0 and "qall!" or "cquit 1")
