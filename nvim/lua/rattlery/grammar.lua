local M = {}

M.pins = {
  rattle = {
    url = "https://github.com/IVRZ-da/tree-sitter-rattle",
    rev = "6f8816a2555a7737bc4c9b9a77072359a57f411f",
    path = "",
  },
  antt = {
    url = "https://github.com/rattlery/editors",
    rev = "fa579aab7b515159a7bed10c55839d0ca3214c62",
    path = "zed/antt-parser",
  },
}

M.plugin = vim.fs.normalize(debug.getinfo(1, "S").source:sub(2)):match("(.*)/lua/rattlery/")

local function run(command, cwd)
  local done = vim.system(command, { cwd = cwd, text = true }):wait()
  if done.code ~= 0 then
    error(table.concat(command, " ") .. " failed: " .. (done.stderr or ""))
  end
end

function M.compiler()
  for _, name in ipairs({ vim.env.CC or "cc", "gcc", "clang", "zig" }) do
    if vim.fn.executable(name) == 1 then
      return name == "zig" and { name, "cc" } or { name }
    end
  end
end

function M.queries()
  local shared = M.plugin .. "/../queries"
  for lang in pairs(M.pins) do
    for _, name in ipairs({ "highlights.scm", "injections.scm" }) do
      local from = shared .. "/" .. lang .. "/" .. name
      if vim.uv.fs_stat(from) then
        vim.fn.mkdir(M.plugin .. "/queries/" .. lang, "p")
        assert(vim.uv.fs_copyfile(from, M.plugin .. "/queries/" .. lang .. "/" .. name))
      end
    end
  end
end

local function parser(lang, pin, compiler)
  local out = M.plugin .. "/parser/" .. lang .. ".so"
  local stamp = M.plugin .. "/build/" .. lang .. ".rev"
  if vim.uv.fs_stat(out) and vim.uv.fs_stat(stamp) and vim.fn.readfile(stamp)[1] == pin.rev then
    return
  end
  local source = vim.fn.tempname()
  vim.fn.mkdir(source, "p")
  run({ "git", "init", "--quiet" }, source)
  run({ "git", "fetch", "--quiet", "--depth", "1", pin.url, pin.rev }, source)
  run({ "git", "checkout", "--quiet", "FETCH_HEAD" }, source)
  local src = source .. "/" .. pin.path .. "/src"
  local command = vim.list_extend(vim.deepcopy(compiler), { "-shared", "-Os", "-I", src, "-o", out })
  if vim.fn.has("win32") == 0 then
    table.insert(command, "-fPIC")
  end
  table.insert(command, src .. "/parser.c")
  if vim.uv.fs_stat(src .. "/scanner.c") then
    table.insert(command, src .. "/scanner.c")
  end
  vim.fn.mkdir(M.plugin .. "/parser", "p")
  run(command, source)
  vim.fn.mkdir(M.plugin .. "/build", "p")
  vim.fn.writefile({ pin.rev }, stamp)
  vim.fn.delete(source, "rf")
end

function M.build()
  M.queries()
  local compiler = M.compiler()
  if not compiler or vim.fn.executable("git") == 0 then
    error("Rattlery needs git and a C compiler to build the grammars.")
  end
  for lang, pin in pairs(M.pins) do
    parser(lang, pin, compiler)
  end
end

return M
