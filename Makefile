export GOMAXPROCS = 4
export GOFLAGS += -p=2
export CARGO_BUILD_JOBS = 2

ACTIONLINT = github.com/rhysd/actionlint/cmd/actionlint@v1.7.12
ZIZMOR = zizmor@1.33.1
GOLICENSES = github.com/google/go-licenses/v2@v2.0.1
GOLANGCI = golangci-lint
CONFIG = .config
YAMLLINT = yamllint@1.38.0

.PHONY: gate zed

gate: zed
	$(GOLANGCI) run --allow-parallel-runners --config $(CONFIG)/golangci.yml
	$(GOLANGCI) fmt --config $(CONFIG)/golangci.yml --diff
	go test -race -count=1 ./...
	go mod tidy -diff
	go tool govulncheck ./...
	GOFLAGS="$(subst -trimpath,,$(GOFLAGS))" go run $(GOLICENSES) check ./... --allowed_licenses=Apache-2.0,MIT,BSD-2-Clause,BSD-3-Clause,ISC,MPL-2.0
	cd vscode && npm ci && npm run build && npm run typecheck && npm run lint && npm test && npm audit
	markdownlint-cli2 --config $(CONFIG)/markdownlint.jsonc "**/*.md" "#**/node_modules" "#**/target"
	typos --config $(CONFIG)/typos.toml
	uvx $(YAMLLINT) -s -c $(CONFIG)/yamllint.yml .
	go run $(ACTIONLINT) -shellcheck= .github/workflows/*.yml
	uvx $(ZIZMOR) --pedantic .github/workflows

zed:
	cd zed && cargo fmt --check
	cd zed && cargo clippy --locked --all-targets
	cd zed && cargo test --locked
	cd zed && cargo build --locked --release --target wasm32-wasip2
	cargo deny --manifest-path zed/Cargo.toml --locked --config .config/deny.toml check

-include */gate.mk
