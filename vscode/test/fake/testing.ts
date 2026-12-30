import type { Range } from './ui';

export class TestMessage {
  public constructor(public readonly message: string) {}
}

export const TestRunProfileKind = { Run: 1 };

export class Items {
  private readonly all = new Map<string, Item>();

  public add(item: Item): void {
    this.all.set(item.id, item);
  }

  public replace(items: readonly Item[]): void {
    this.all.clear();
    for (const item of items) {
      this.add(item);
    }
  }

  public forEach(run: (item: Item) => void): void {
    for (const item of this.all.values()) {
      run(item);
    }
  }
}

export interface Item {
  readonly id: string;
  readonly label: string;
  readonly uri: unknown;
  readonly children: Items;
  range?: Range;
}

interface Request {
  readonly include?: readonly Item[];
  readonly exclude?: readonly Item[];
}

type RunHandler = (request: Request, token: unknown) => Promise<void>;

export const testing = {
  items: new Items(),
  resolve: undefined as ((item: Item | undefined) => Promise<void>) | undefined,
  run: undefined as RunHandler | undefined,
  results: [] as unknown[][],
};

const note =
  (state: string) =>
  (item: Item, ...rest: unknown[]): void => {
    testing.results.push([state, item.label, ...rest]);
  };

export const tests = {
  createTestController: () => ({
    items: testing.items,
    get resolveHandler() {
      return testing.resolve;
    },
    set resolveHandler(handler: typeof testing.resolve) {
      testing.resolve = handler;
    },
    createTestItem: (id: string, label: string, uri: unknown): Item => ({
      id,
      label,
      uri,
      children: new Items(),
    }),
    createRunProfile: (_label: string, _kind: number, handler: RunHandler) => {
      testing.run = handler;
    },
    createTestRun: () => ({
      started: note('started'),
      passed: note('passed'),
      failed: note('failed'),
      skipped: note('skipped'),
      errored: note('errored'),
      appendOutput: (text: string) => testing.results.push(['output', text]),
      end: () => testing.results.push(['end']),
    }),
    dispose: () => undefined,
  }),
};
