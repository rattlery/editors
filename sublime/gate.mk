RUFF = ruff@0.17.8

.PHONY: sublime

gate: sublime

sublime:
	uvx $(RUFF) check sublime
	uvx $(RUFF) format --diff sublime
