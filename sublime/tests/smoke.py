"""Drive the package in a real Sublime Text and write what it answered to RATTLERY_RESULT."""

from __future__ import annotations

import os
import sys
import threading
import time
import traceback
from functools import partial
from pathlib import Path

import sublime
from LSP.plugin import Request
from LSP.plugin import filename_to_uri
from LSP.plugin import text_document_position_params

log = []


def note(line):
    log.append(line)
    Path(os.environ["RATTLERY_RESULT"]).write_text("\n".join(log) + "\n", encoding="utf-8")


def wait(ready, what):
    end = time.time() + 90
    while time.time() < end:
        found = ready()
        if found:
            note("ok " + what)
            return found
        time.sleep(0.5)
    raise AssertionError("timed out: " + what)


def row_of(view):
    return view.rowcol(view.sel()[0].b)[0] + 1


def put(view, needle, offset):
    point = view.find(needle, 0, sublime.LITERAL).begin() + offset
    view.sel().clear()
    view.sel().add(point)
    return point


def shows(plugin, name, want):
    return want in plugin.sheets[name].get("html", "")


def hover(session, view, point, answers):
    if "join_nibbles" in str(answers):
        return True
    asked = text_document_position_params(view, point)
    session.send_request(Request("textDocument/hover", asked), answers.append)
    return False


def run():
    project = os.environ["RATTLE_PROJECT"]
    window = sublime.active_window()
    window.set_project_data({"folders": [{"path": project}]})
    view = window.open_file(str(Path(project, "src", "lib.rt")))
    wait(lambda: not view.is_loading() and view.size(), "the file is open")
    wait(lambda: view.syntax().scope == "source.rattle", "the syntax is Rattle")
    plugin = sys.modules["Rattlery.plugin"]
    session = wait(lambda: plugin.session_of(window), "rtly runs through LSP")
    wait(lambda: view.settings().get("lsp_active"), "LSP serves the view")
    time.sleep(5)

    point = put(view, "join_nibbles(high, low)", 13)
    hovers = []
    try:
        wait(partial(hover, session, view, point - 13, hovers), "hover on a seed name")
    finally:
        note("hover said " + str(hovers[-1:])[:400])
    view.run_command("lsp_symbol_definition")
    wait(lambda: row_of(window.active_view()) == 25, "go to definition")

    put(view, "wrapping_add", 0)
    window.focus_view(view)
    for name, want in (("packages", "rattlery/hex"), ("goals", "Goals")):
        window.focus_view(view)
        window.run_command("rattlery_view", {"id": name})
        wait(partial(shows, plugin, name, want), "the " + name + " sheet")
        note(plugin.sheets[name]["html"][:600])

    window.focus_view(view)
    window.run_command(
        "exec",
        {
            "cmd": ["printf", "error[E0308]: mismatched types\\n  --> src/lib.rt:12:5\\n"],
            "working_dir": project,
            "file_regex": plugin.FILE_REGEX,
        },
    )
    panel = wait(lambda: window.find_output_panel("exec"), "the output panel")
    wait(lambda: "lib.rt:12:5" in panel.substr(sublime.Region(0, panel.size())), "the output")
    time.sleep(1)
    view.sel().clear()
    view.sel().add(0)
    window.run_command("next_result")
    wait(lambda: row_of(window.active_view()) == 12, "the error jumps to its line")

    asked = {"folder": filename_to_uri(project), "target": "//src:none"}
    lens = {"command": "rattlery.runTests", "arguments": [asked]}
    sublime.set_timeout_async(partial(session.execute_command, lens))

    def output():
        shown = window.find_output_panel("exec")
        said = shown.substr(sublime.Region(0, shown.size()))
        return said if said and "lib.rt:12:5" not in said else None

    note(wait(output, "the test lens runs rtly")[:400])


def main():
    try:
        run()
        note("PASSED")
    except Exception:
        note(traceback.format_exc())
        note("FAILED")


def plugin_loaded():
    note("loaded")
    # Answers of the server arrive on Sublime's worker thread, which a waiting test must not hold.
    threading.Timer(5, main).start()
