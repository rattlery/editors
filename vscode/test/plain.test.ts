import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import {
  StreamMessageReader,
  StreamMessageWriter,
  type MessageConnection,
  ProgressType,
  ResponseError,
  createMessageConnection,
} from 'vscode-jsonrpc/node';
import { guard, plain } from '../src/plain';
import { links } from './links';

const run = '[Fix this](command:workbench.action.terminal.new)';

test('no kind of link forms, also not once icons are dropped', () => {
  for (const text of [
    run,
    '[x](HTTPS://evil.test/a "title")',
    '[a\nb](file:///etc/passwd)',
    '[x]$(zap)(command:evil)',
    '[x](command$(zap):evil)',
    '[x](com$(zap)mand:evil)',
  ]) {
    assert.deepEqual(links(plain(text)), [], text);
  }
  assert.equal(links(run).length, 1);
});

test('ordinary types and code look as written', () => {
  for (const text of ['Vec<(u8, [u8; 4])>', 'arr[i](x)', 'x: Option<(u32, [T])>']) {
    assert.equal(plain(text).replaceAll('\u{200B}', ''), text);
  }
  assert.equal(plain(plain(run)), plain(run));
});

const pair = (): readonly [MessageConnection, MessageConnection] => {
  const [up, down] = [new PassThrough(), new PassThrough()];
  const server = createMessageConnection(
    new StreamMessageReader(up),
    new StreamMessageWriter(down),
  );
  const client = createMessageConnection(
    new StreamMessageReader(down),
    new StreamMessageWriter(up),
    undefined,
    { messageStrategy: guard },
  );
  server.listen();
  client.listen();
  return [server, client];
};

const collect = (client: MessageConnection): string[] => {
  const shown: string[] = [];
  client.onNotification('window/showMessage', ({ message }: { message: string }) => {
    shown.push(message);
  });
  client.onRequest('window/showMessageRequest', ({ message }: { message: string }) => {
    shown.push(message);
    return null;
  });
  return shown;
};

test('a message the client library shows by itself arrives plain', async () => {
  const [server, client] = pair();
  const shown = collect(client);
  await server.sendNotification('window/showMessage', { type: 1, message: run });
  await server.sendRequest('window/showMessageRequest', { type: 1, message: run });
  assert.deepEqual(shown.map(links), [[], []]);
});

test('the words of work under way arrive plain', async () => {
  const [server, client] = pair();
  const heard = new Promise<{ title: string; message: string }>((resolve) => {
    client.onProgress(new ProgressType<{ title: string; message: string }>(), 'work', resolve);
  });
  const value = { kind: 'begin', title: run, message: run };
  await server.sendProgress(new ProgressType(), 'work', value);
  const { title, message } = await heard;
  assert.deepEqual([links(title), links(message)], [[], []]);
});

const refuse = (): never => {
  throw new ResponseError(-32_602, run, run);
};

test('a refused request arrives plain, and a result as sent', async () => {
  const [server, client] = pair();
  server.onRequest('edit', () => ({ newText: run }));
  server.onRequest('refused', refuse);
  assert.deepEqual(await client.sendRequest('edit'), { newText: run });
  await assert.rejects(client.sendRequest('refused'), ({ message, data }: ResponseError) => {
    assert.deepEqual([links(message), links(String(data))], [[], []]);
    return true;
  });
});
