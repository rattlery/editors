"""Rattle and AnTT with rtly through the LSP package."""

from __future__ import annotations

import html
from pathlib import Path

import sublime
import sublime_plugin
from LSP.plugin import LspPlugin
from LSP.plugin import LspWindowCommand
from LSP.plugin import Promise
from LSP.plugin import Request
from LSP.plugin import command_handler
from LSP.plugin import filename_to_uri
from LSP.plugin import notification_handler
from LSP.plugin import parse_uri
from LSP.plugin import text_document_position_params

FILE_REGEX = r"^\s*--> (.+):(\d+):(\d+)\s*$"
sheets = {}


def path_of(uri):
    scheme, path = parse_uri(uri)
    return path if scheme == "file" else None


def text(value):
    return html.escape(str(value), quote=True).replace("\n", "<br>")


def link(key, label, kind, index):
    url = sublime.command_url("rattlery_link", {"key": key, "kind": kind, "index": index})
    return '<a href="{}">{}</a>'.format(html.escape(url, quote=True), text(label))


def indented(depth, body):
    return '<div style="padding-left: {}rem">{}</div>'.format(depth, body)


def target(state, value):
    state["targets"].append(value)
    return len(state["targets"]) - 1


def node(key, state, one, depth):
    label = text(one["label"])
    if one.get("open"):
        label = link(key, one["label"], "open", target(state, one["open"]))
    parts = [label]
    if one.get("detail"):
        parts.append(text(one["detail"]))
    parts.extend(link(key, "[{}]".format(act["title"]), "act", target(state, act)) for act in one.get("acts") or [])
    rows = [indented(2 * depth, " &nbsp;".join(parts))]
    children = one.get("children") or []
    if one.get("more"):
        if one["id"] in state["more"]:
            children = state["more"][one["id"]]
        else:
            rows.append(indented(2 * depth + 2, link(key, "more", "more", target(state, one["id"]))))
    for child in children:
        rows.extend(node(key, state, child, depth + 1))
    return rows


def render(key, state, page):
    state["targets"] = []
    rows = ['<body id="rattlery"><h2>{}</h2>'.format(text(page["title"]))]
    if page.get("markdown"):
        rows.append("<p>{}</p>".format(text(page["markdown"])))
    for one in page.get("nodes") or []:
        rows.extend(node(key, state, one, 0))
    if page.get("asOf"):
        rows.append("<p>As of {}</p>".format(text(page["asOf"])))
    rows.append("<p>{}</p></body>".format(link(key, "Refresh", "refresh", 0)))
    return "".join(rows)


def session_of(window):
    return RattleryViewCommand(window).session()


def show(window, key):
    state = sheets.get(key)
    session = session_of(window)
    if state is None or session is None:
        return

    def draw(page):
        state["html"] = render(key, state, page)
        sheet = state.get("sheet")
        if sheet is None or sheet.window() is None:
            state["sheet"] = window.new_html_sheet("Rattlery: " + page["title"], state["html"])
        else:
            sheet.set_contents(state["html"])

    def failed(error):
        window.status_message("rtly: " + str(error.get("message")))

    session.send_request_async(Request("rattlery/view", state["ask"]), draw, failed)


def execute(window, command, arguments):
    session = session_of(window)
    if session is None:
        window.status_message("rtly is not running: open a Rattle file")
        return

    def done(reply):
        if isinstance(reply, dict) and reply.get("error"):
            window.status_message("rtly: " + str(reply["error"].get("message")))

    session.execute_command({"command": command, "arguments": arguments}, progress=True).then(done)


class Rattlery(LspPlugin):
    @classmethod
    def is_applicable_async(cls, context):
        syntax = context.view.syntax()
        toml = syntax and syntax.scope == "source.toml"
        if toml and Path(context.view.file_name() or "").name != "rtly.toml":
            return False
        return super().is_applicable_async(context)

    def window(self):
        session = self.weaksession()
        return session.window if session else sublime.active_window()

    def job(self, job, arguments):
        asked = arguments[0]
        target = asked["target"]
        words = ["--", target] if job == "test" else ["--bin", target.rsplit(":", 1)[-1]]
        self.window().run_command(
            "exec",
            {"cmd": ["rtly", job, *words], "working_dir": path_of(asked["folder"]), "file_regex": FILE_REGEX},
        )
        return Promise.resolve(None)

    @command_handler("rattlery.run")
    def run_job(self, arguments):
        return self.job("run", arguments)

    @command_handler("rattlery.build")
    def build_job(self, arguments):
        return self.job("build", arguments)

    @command_handler("rattlery.runTests")
    def test_job(self, arguments):
        return self.job("test", arguments)

    @command_handler("rattlery.showGoals")
    def show_goals(self, _arguments):
        self.window().run_command("rattlery_view", {"id": "goals"})
        return Promise.resolve(None)

    @command_handler("rattlery.pinGoals")
    def pin_goals(self, arguments):
        return self.show_goals(arguments)

    @command_handler("rattlery.openPage")
    def open_page(self, arguments):
        self.window().run_command("rattlery_view", arguments[0])
        return Promise.resolve(None)

    @command_handler("rattlery.addPackage")
    def add_package(self, _arguments):
        self.window().run_command("rattlery_server", {"name": "add"})
        return Promise.resolve(None)

    @command_handler("rattlery.copyGoal")
    def copy_goal(self, arguments):
        sublime.set_clipboard(arguments[0])
        return Promise.resolve(None)

    @notification_handler("rattlery/viewChanged")
    def view_changed(self, params):
        for key, state in list(sheets.items()):
            if state["ask"]["id"] == params["id"]:
                show(self.window(), key)


class RattleryViewCommand(LspWindowCommand):
    session_name = "Rattlery"

    def run(self, id, uri=None, node=None, position=None):
        ask = {"id": id}
        view = self.window.active_view()
        if view and view.file_name():
            ask["uri"] = filename_to_uri(view.file_name())
            if id == "goals":
                ask["position"] = text_document_position_params(view, view.sel()[0].b)["position"]
        given = (("uri", uri), ("node", node), ("position", position))
        ask.update({name: value for name, value in given if value is not None})
        sheet = sheets.get(id, {}).get("sheet")
        sheets[id] = {"ask": ask, "more": {}, "sheet": sheet}
        sublime.set_timeout_async(lambda: show(self.window, id))


class RattleryLinkCommand(sublime_plugin.WindowCommand):
    def run(self, key, kind, index):
        state = sheets.get(key)
        if state is None:
            return
        if kind == "refresh":
            sublime.set_timeout_async(lambda: show(self.window, key))
            return
        value = state["targets"][index]
        if kind == "open":
            self.open(value)
        elif kind == "act":
            self.act(value)
        else:
            sublime.set_timeout_async(lambda: self.more(key, state, value))

    def open(self, place):
        path = path_of(place["uri"])
        if path:
            start = place["range"]["start"]
            name = "{}:{}:{}".format(path, start["line"] + 1, start["character"] + 1)
            self.window.open_file(name, sublime.ENCODED_POSITION)

    def act(self, act):
        command = act["command"]
        if not command.startswith("rattlery."):
            return
        if act.get("ask") and not sublime.ok_cancel_dialog(act["ask"]):
            return
        arguments = [act["args"]] if act.get("args") is not None else []
        sublime.set_timeout_async(lambda: execute(self.window, command, arguments))

    def more(self, key, state, node):
        session = session_of(self.window)
        if session is None:
            return

        def got(page):
            state["more"][node] = page.get("nodes") or []
            show(self.window, key)

        session.send_request_async(Request("rattlery/view", dict(state["ask"], node=node)), got)


class RattleryServerCommand(sublime_plugin.WindowCommand):
    def run(self, name, value=None):
        wanted = {"search": "query", "add": "packages", "remove": "packages"}.get(name)
        if wanted and value is None:
            self.window.show_input_panel(
                "Rattlery " + name + ":",
                "",
                lambda typed: self.run(name, typed),
                None,
                None,
            )
            return
        view = self.window.active_view()
        folders = self.window.folders()
        here = str(Path(view.file_name()).parent) if view and view.file_name() else None
        folder = next((one for one in folders if here and here.startswith(one)), here or (folders or [None])[0])
        if folder is None:
            return
        arguments = {"folder": filename_to_uri(folder)}
        if wanted:
            arguments[wanted] = [value] if wanted == "packages" else value
        command = "rattlery.server." + name
        sublime.set_timeout_async(lambda: execute(self.window, command, [arguments]))


def plugin_loaded():
    Rattlery.register()


def plugin_unloaded():
    Rattlery.unregister()
