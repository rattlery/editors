import type { Message, MessageStrategy } from 'vscode-languageclient/node';

// VS Code draws [text](command:id) as a link, and drops $(icon) first in places, so neither may form.
export const plain = (text: string): string => text.replaceAll(/(?<=[\]$])\(/gu, '\u{200B}(');

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

const worded = (part: unknown): unknown => {
  if (!isRecord(part)) {
    return part;
  }
  const { message, data } = part;
  return {
    ...part,
    ...(typeof message === 'string' && { message: plain(message) }),
    ...((typeof data === 'string' || Array.isArray(data)) && { data: plain(String(data)) }),
  };
};

const shows: readonly unknown[] = ['window/showMessage', 'window/showMessageRequest'];

// Results stay as sent, since they carry edits of the user's files.
const cleaned = (message: Message): Message => {
  const parts: Message & { method?: unknown; params?: unknown; error?: unknown } = message;
  if (shows.includes(parts.method)) {
    return { ...parts, params: worded(parts.params) } as Message;
  }
  return parts.error === undefined
    ? message
    : ({ ...parts, error: worded(parts.error) } as Message);
};

// The client library shows messages and refused requests by itself, so they are cleaned on the way in.
export const guard: MessageStrategy = {
  handleMessage: (message, next): ReturnType<typeof next> => next(cleaned(message)),
};
