use alloc::collections::BTreeSet;

use zed_extension_api::serde_json::{Value, from_str};

const ZED_CAPTURES: &str = "attribute boolean comment comment.doc constant constant.builtin constructor \
    embedded emphasis emphasis.strong enum function hint keyword label link_text link_uri number operator \
    predictive preproc primary property punctuation punctuation.bracket punctuation.delimiter \
    punctuation.list_marker punctuation.special string string.escape string.regex string.special \
    string.special.symbol tag tag.doctype text.literal title type type.builtin variable variable.special \
    variable.parameter variant";

const HIGHLIGHTS: [&str; 2] = [
    include_str!("../languages/rattle/highlights.scm"),
    include_str!("../languages/antt/highlights.scm"),
];

const RUNNABLES: &str = include_str!("../languages/rattle/runnables.scm");

const TASKS: &str = include_str!("../languages/rattle/tasks.json");

fn captures(query: &str) -> BTreeSet<&str> {
    query
        .split('"')
        .step_by(2)
        .flat_map(|code| code.split('@').skip(1))
        .filter_map(|rest| {
            rest.split(|next: char| !(next.is_alphanumeric() || next == '.' || next == '_'))
                .next()
        })
        .filter(|name| !name.starts_with('_'))
        .collect()
}

#[test]
fn highlights_use_only_captures_zed_knows() {
    let known: BTreeSet<&str> = ZED_CAPTURES.split_whitespace().collect();
    for query in HIGHLIGHTS {
        let used = captures(query);
        assert!(!used.is_empty(), "no captures");
        let unknown: Vec<&&str> = used.difference(&known).collect();
        assert!(unknown.is_empty(), "{unknown:?}");
    }
}

#[test]
fn the_shared_queries_are_the_ones_zed_gets() {
    for (shared, own) in [
        (
            include_str!("../../queries/rattle/highlights.scm"),
            include_str!("../languages/rattle/highlights.scm"),
        ),
        (
            include_str!("../../queries/rattle/injections.scm"),
            include_str!("../languages/rattle/injections.scm"),
        ),
        (
            include_str!("../../queries/antt/highlights.scm"),
            include_str!("../languages/antt/highlights.scm"),
        ),
    ] {
        assert_eq!(shared, own, "copy the file from queries/");
    }
}

#[test]
fn every_run_mark_has_a_task() {
    let tasks: Vec<Value> = from_str(TASKS).unwrap_or_default();
    let jobs: BTreeSet<&str> = tasks
        .iter()
        .filter_map(|task| task.pointer("/args/0").and_then(Value::as_str))
        .collect();
    assert_eq!(jobs, ["build", "check", "test"].into(), "the three jobs");
    let bound: BTreeSet<&str> = tasks
        .iter()
        .filter_map(|task| task.pointer("/tags").and_then(Value::as_array))
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let marked: BTreeSet<&str> = RUNNABLES
        .split("(#set! tag ")
        .skip(1)
        .filter_map(|rest| rest.split(')').next())
        .collect();
    assert_eq!(bound, marked, "tags of tasks and of run marks");
}
