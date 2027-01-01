export class ThemeIcon {
  public constructor(public readonly id: string) {}
}

export class ThemeColor {
  public constructor(public readonly id: string) {}
}

export class Position {
  public constructor(
    public readonly line: number,
    public readonly character: number,
  ) {}
}

export class Range {
  public readonly start: Position;
  public readonly end: Position;

  public constructor(line: number, character: number, endLine: number, endCharacter: number) {
    this.start = new Position(line, character);
    this.end = new Position(endLine, endCharacter);
  }
}

export class Selection {
  public readonly active: Position;

  public constructor(
    public readonly anchor: Position,
    active: Position,
  ) {
    this.active = active;
  }
}

export class FileDecoration {
  public constructor(
    public readonly badge: string,
    public readonly tooltip: string,
    public readonly color: ThemeColor,
  ) {}
}

export class TreeItem {
  public accessibilityInformation: { label: string } | undefined;
  public contextValue: string | undefined;
  public description: string | undefined;
  public tooltip: string | undefined;
  public iconPath: ThemeIcon | undefined;
  public command: { command: string; arguments: unknown[] } | undefined;

  public constructor(
    public readonly label: string,
    public readonly collapsibleState: number,
  ) {}
}

export const TreeItemCollapsibleState = { None: 0, Collapsed: 1 };
export const ViewColumn = { Active: -1, Beside: -2 };
export const TextEditorRevealType = { InCenterIfOutsideViewport: 2 };

export interface Panel {
  readonly type: string;
  readonly column: number;
  revealed: number;
  title: string;
  readonly options: unknown;
  readonly webview: { html: string };
}

export interface View {
  message?: string;
  readonly provider: unknown;
}
