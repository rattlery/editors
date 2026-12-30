import { Emitter } from './emitter';
import type { Range, Selection } from './ui';

export interface Editor {
  readonly document: { readonly uri: { toString: () => string }; readonly languageId: string };
  selection: Pick<Selection, 'active'> | { readonly active: { line: number; character: number } };
  readonly marks: Map<string, { range: Range; hoverMessage: string }[]>;
  setDecorations: (
    type: { readonly key: string },
    ranges: { range: Range; hoverMessage: string }[],
  ) => void;
  edit: (
    change: (builder: { replace: (at: unknown, text: string) => void }) => void,
  ) => Promise<boolean>;
}

export const editors = {
  visible: [] as Editor[],
  replaced: [] as string[],
  clipboard: [] as string[],
  moved: new Emitter<{ textEditor: Editor }>(),
  activated: new Emitter<Editor | undefined>(),
  shown: new Emitter<Editor[]>(),
};

export const editor = (
  uri: { toString: () => string },
  line = 0,
  languageId = 'rattle',
): Editor => {
  const marks: Editor['marks'] = new Map();
  return {
    document: { uri, languageId },
    selection: { active: { line, character: 0 } },
    marks,
    setDecorations: (type, ranges) => {
      marks.set(type.key, ranges);
    },
    edit: async (change) => {
      change({
        replace: (_at, text) => {
          editors.replaced.push(text);
        },
      });
      return Promise.resolve(true);
    },
  };
};
