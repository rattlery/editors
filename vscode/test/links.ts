// The pattern of src/vs/base/common/linkedText.ts in VS Code, run after icons are dropped.
const link =
  /\[[^\]]+\]\((?:https?:\/\/|command:|file:)[^)\s]+(?: (?<quote>["']).+?\k<quote>)?\)/giu;

export const links = (text: string): readonly string[] =>
  text.replaceAll(/\$\([\w~-]+\)/gu, '').match(link) ?? [];
