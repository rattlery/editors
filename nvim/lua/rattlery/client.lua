local trust = require("rattlery.trust")

local M = {}

M.name = "rtly"
M.markers = { "rtly.toml", "rattlery.json", "antt-project.json", "MODULE.bazel" }

function M.settings()
  return vim.g.rattlery or {}
end

-- A bare name would let Windows start an rtly.exe that lies in the project folder.
function M.program()
  local set = M.settings().path
  if set and set ~= "" then
    return set
  end
  local windows = vim.fn.has("win32") == 1
  local name = windows and "rtly.exe" or "rtly"
  for dir in vim.gsplit(vim.env.PATH or "", windows and ";" or ":", { trimempty = true }) do
    local path = vim.fs.normalize(dir) .. "/" .. name
    if (path:match("^/") or path:match("^%a:/")) and vim.fn.executable(path) == 1 then
      return path
    end
  end
end

M.missing = "rtly is not on PATH. Install it from https://rattlery.dev"

function M.root(bufnr)
  local name = vim.api.nvim_buf_get_name(bufnr)
  if name == "" or vim.bo[bufnr].buftype ~= "" then
    return vim.fs.root(assert(vim.uv.cwd()), M.markers)
  end
  return vim.fs.root(name, M.markers)
end

local function options(root)
  local set = M.settings()
  local out = {}
  for _, key in ipairs({ "offline", "check", "hints", "lint", "prereleases", "language" }) do
    out[key] = set[key]
  end
  out.trusted = trust.granted(root)
  return out
end

function M.config()
  local warned = false
  return {
    cmd = function(dispatchers)
      local env = M.settings().offline and { RTLY_OFFLINE = "1" } or nil
      return vim.lsp.rpc.start({ M.program(), "lsp" }, dispatchers, { env = env })
    end,
    filetypes = { "rattle", "antt", "toml" },
    root_dir = function(bufnr, on_dir)
      local file = vim.api.nvim_buf_get_name(bufnr)
      if vim.bo[bufnr].filetype == "toml" and vim.fs.basename(file) ~= "rtly.toml" then
        return
      end
      if not M.program() then
        if not warned then
          warned = true
          vim.notify(M.missing, vim.log.levels.WARN)
        end
        return
      end
      local root = M.root(bufnr)
      trust.granted(root)
      on_dir(root)
    end,
    -- rtly takes one answer about trust for all it serves, so each folder gets its own server.
    reuse_client = function(client, config)
      return client.name == config.name and client.config.root_dir == config.root_dir
    end,
    before_init = function(params, config)
      params.initializationOptions =
        vim.tbl_extend("force", params.initializationOptions or {}, options(config.root_dir))
      config.init_options = params.initializationOptions
    end,
    settings = { rattlery = M.settings() },
    handlers = {
      ["rattlery/viewChanged"] = function(_, result)
        require("rattlery.view").changed(result.id)
      end,
      ["rattlery/testEvent"] = function(_, result)
        require("rattlery.run").event(result)
      end,
      ["workspace/executeCommand"] = function(err, result)
        require("rattlery.view").reply(err, result)
      end,
    },
  }
end

function M.get()
  local bufnr = vim.api.nvim_get_current_buf()
  local found = vim.lsp.get_clients({ name = M.name, bufnr = bufnr })[1]
    or vim.lsp.get_clients({ name = M.name })[1]
  if found then
    return found
  end
  if not M.program() then
    vim.notify(M.missing, vim.log.levels.ERROR)
    return
  end
  local config = vim.deepcopy(vim.lsp.config[M.name])
  config.name = M.name
  config.root_dir = M.root(bufnr)
  local id = vim.lsp.start(config, { attach = false })
  local client = id and vim.lsp.get_client_by_id(id)
  if client then
    vim.wait(5000, function()
      return client.initialized == true
    end)
  end
  return client
end

function M.restart(root)
  for _, client in ipairs(vim.lsp.get_clients({ name = M.name })) do
    if client.config.root_dir == root then
      local buffers = vim.tbl_keys(client.attached_buffers)
      client:stop()
      vim.wait(5000, function()
        return client:is_stopped()
      end)
      for _, bufnr in ipairs(buffers) do
        vim.bo[bufnr].filetype = vim.bo[bufnr].filetype
      end
    end
  end
end

return M
