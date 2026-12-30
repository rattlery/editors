import type { ExtensionContext } from 'vscode';
import { part as agents } from './agents';
import { part as goals } from './goals';
import { part as others } from './others';
import type { Session } from './session';
import { part as start } from './start';
import { part as tests } from './tests';
import { part as views } from './views';

export interface Part {
  readonly start: (context: ExtensionContext, session: Session) => void;
}

export const parts: readonly Part[] = [views, goals, tests, start, others, agents];
