if vim.g.loaded_rattlery then
  return
end
vim.g.loaded_rattlery = true

if vim.fn.has("nvim-0.11.2") == 0 then
  vim.notify("Rattlery needs Neovim 0.11.2 or later.", vim.log.levels.WARN)
  return
end

vim.filetype.add({ extension = { rt = "rattle", rti = "rattle", antt = "antt" } })
vim.treesitter.language.register("antt", { "antt", "AnTT" })
vim.api.nvim_set_hl(0, "@variant.rattle", { link = "@constant", default = true })

require("rattlery.commands").register()
vim.lsp.enable("rtly")

vim.api.nvim_create_user_command("Rattlery", function(given)
  require("rattlery.commands").run(given.fargs)
end, {
  nargs = "+",
  complete = function(lead)
    return require("rattlery.commands").complete(lead)
  end,
})

local group = vim.api.nvim_create_augroup("rattlery", {})

vim.api.nvim_create_autocmd({ "CursorMoved", "CursorMovedI" }, {
  group = group,
  callback = function(event)
    if vim.bo[event.buf].filetype == "rattle" or vim.bo[event.buf].filetype == "antt" then
      require("rattlery.view").follow(event.buf)
    end
  end,
})

vim.api.nvim_create_autocmd("LspAttach", {
  group = group,
  callback = function(event)
    local client = vim.lsp.get_client_by_id(event.data.client_id)
    if not client or client.name ~= "rtly" then
      return
    end
    local bufnr = event.buf
    local function map(key, what, desc)
      vim.keymap.set("n", key, what, { buffer = bufnr, desc = desc })
    end
    map("gd", vim.lsp.buf.definition, "Go to definition")
    map("grl", vim.lsp.codelens.run, "Run the lens")
    vim.lsp.completion.enable(true, client.id, bufnr, { autotrigger = true })
    if client:supports_method("textDocument/inlayHint") and (vim.g.rattlery or {}).hints ~= false then
      vim.lsp.inlay_hint.enable(true, { bufnr = bufnr })
    end
    if client:supports_method("textDocument/foldingRange") and vim.wo.foldmethod == "manual" then
      vim.wo[0][0].foldmethod = "expr"
      vim.wo[0][0].foldexpr = "v:lua.vim.lsp.foldexpr()"
      vim.wo[0][0].foldlevel = 99
    end
    if client:supports_method("textDocument/codeLens") then
      if vim.lsp.codelens.enable then
        vim.lsp.codelens.enable(true, { bufnr = bufnr })
      else
        local function refresh()
          vim.lsp.codelens.refresh({ bufnr = bufnr })
        end
        vim.api.nvim_create_autocmd(
          { "BufEnter", "InsertLeave", "BufWritePost" },
          { group = group, buffer = bufnr, callback = refresh }
        )
        refresh()
      end
    end
  end,
})
