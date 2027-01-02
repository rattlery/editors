local here = vim.fs.normalize(debug.getinfo(1, "S").source:sub(2)):match("(.*)/")
dofile((here or ".") .. "/lua/rattlery/grammar.lua").build()
