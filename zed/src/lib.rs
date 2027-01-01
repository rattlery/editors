use zed_extension_api::{
    self as zed, ContextServerId, LanguageServerId, Os, Project, Result, Worktree,
    serde_json::{Map, Value},
    settings::{CommandSettings, ContextServerSettings, LspSettings},
};

#[cfg(test)]
extern crate alloc;

#[cfg(test)]
mod files;

const PROGRAM: &str = "rtly";
const ARGUMENT: &str = "lsp";
const AGENT_ARGUMENT: &str = "mcp";
const SECTION: &str = "rattlery";

struct Rattlery;

impl zed::Extension for Rattlery {
    fn new() -> Self {
        Self
    }

    fn language_server_command(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &Worktree,
    ) -> Result<zed::Command> {
        let binary = LspSettings::for_worktree(language_server_id.as_ref(), worktree)?.binary;
        let (os, _) = zed::current_platform();
        command(binary, || worktree.which(PROGRAM), worktree.shell_env(), os)
    }

    fn language_server_initialization_options(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &Worktree,
    ) -> Result<Option<Value>> {
        Ok(LspSettings::for_worktree(language_server_id.as_ref(), worktree)?.settings)
    }

    fn language_server_workspace_configuration(
        &mut self,
        language_server_id: &LanguageServerId,
        worktree: &Worktree,
    ) -> Result<Option<Value>> {
        Ok(
            LspSettings::for_worktree(language_server_id.as_ref(), worktree)?
                .settings
                .map(configuration),
        )
    }

    fn context_server_command(
        &mut self,
        context_server_id: &ContextServerId,
        project: &Project,
    ) -> Result<zed::Command> {
        let settings = ContextServerSettings::for_project(context_server_id.as_ref(), project)?;
        Ok(context_server(settings.command))
    }
}

fn context_server(set: Option<CommandSettings>) -> zed::Command {
    let (path, arguments, env) =
        set.map_or((None, None, None), |own| (own.path, own.arguments, own.env));
    zed::Command {
        command: path.unwrap_or_else(|| PROGRAM.to_owned()),
        args: arguments.unwrap_or_else(|| vec![AGENT_ARGUMENT.to_owned()]),
        env: env.into_iter().flatten().collect(),
    }
}

fn command(
    binary: Option<CommandSettings>,
    found: impl FnOnce() -> Option<String>,
    mut env: Vec<(String, String)>,
    os: Os,
) -> Result<zed::Command> {
    let (path, arguments, extra) =
        binary.map_or((None, None, None), |set| (set.path, set.arguments, set.env));
    let Some(program) = path.or_else(found) else {
        return Err(missing(os));
    };
    env.extend(extra.into_iter().flatten());
    Ok(zed::Command {
        command: program,
        args: arguments.unwrap_or_else(|| vec![ARGUMENT.to_owned()]),
        env,
    })
}

fn missing(os: Os) -> String {
    let install = match os {
        Os::Windows => "irm https://rattlery.dev/install.ps1 | iex",
        Os::Mac | Os::Linux => "curl -fsSL https://rattlery.dev/install.sh | sh",
    };
    format!("rtly is not on PATH. Install it with: {install}")
}

fn configuration(settings: Value) -> Value {
    Value::Object(Map::from_iter([(SECTION.to_owned(), settings)]))
}

zed::register_extension!(Rattlery);

#[cfg(test)]
mod tests {
    use super::{CommandSettings, Os, command, configuration, context_server};
    use zed_extension_api::serde_json::json;

    fn pair(name: &str, value: &str) -> (String, String) {
        (name.to_owned(), value.to_owned())
    }

    type Parts = (String, Vec<String>, Vec<(String, String)>);

    fn parts(
        binary: Option<CommandSettings>,
        found: Option<&str>,
        shell: Vec<(String, String)>,
        os: Os,
    ) -> Result<Parts, String> {
        command(binary, || found.map(str::to_owned), shell, os)
            .map(|started| (started.command, started.args, started.env))
    }

    #[test]
    fn starts_the_rtly_on_path() {
        let shell = vec![pair("RTLY_OFFLINE", "1")];
        assert_eq!(
            parts(None, Some("/bin/rtly"), shell.clone(), Os::Linux),
            Ok(("/bin/rtly".to_owned(), vec!["lsp".to_owned()], shell)),
            "the program, its argument and the environment"
        );
    }

    #[test]
    fn the_settings_win() {
        let set = CommandSettings {
            path: Some("/opt/rtly".to_owned()),
            arguments: Some(vec!["lsp".to_owned(), "--more".to_owned()]),
            env: Some([pair("A", "2")].into()),
        };
        assert_eq!(
            parts(Some(set), Some("/bin/rtly"), vec![pair("A", "1")], Os::Mac),
            Ok((
                "/opt/rtly".to_owned(),
                vec!["lsp".to_owned(), "--more".to_owned()],
                vec![pair("A", "1"), pair("A", "2")],
            )),
            "the set values, and the set variable last"
        );
    }

    #[test]
    fn gives_agents_rtly_mcp() {
        let started = context_server(None);
        assert_eq!(
            (started.command, started.args, started.env),
            ("rtly".to_owned(), vec!["mcp".to_owned()], Vec::new()),
            "rtly from PATH"
        );
        let own = context_server(Some(CommandSettings {
            path: Some("/opt/rtly".to_owned()),
            arguments: None,
            env: Some([pair("A", "2")].into()),
        }));
        assert_eq!(
            (own.command, own.args, own.env),
            (
                "/opt/rtly".to_owned(),
                vec!["mcp".to_owned()],
                vec![pair("A", "2")]
            ),
            "the set values"
        );
    }

    #[test]
    fn says_how_to_install() {
        for (os, script) in [
            (Os::Linux, "install.sh"),
            (Os::Mac, "install.sh"),
            (Os::Windows, "install.ps1"),
        ] {
            let said = parts(None, None, Vec::new(), os).err().unwrap_or_default();
            assert!(said.contains(script) && !said.contains('\n'), "{said}");
        }
    }

    #[test]
    fn puts_the_settings_in_the_section_of_the_server() {
        assert_eq!(
            configuration(json!({"offline": true})),
            json!({"rattlery": {"offline": true}}),
            "the section"
        );
    }
}
