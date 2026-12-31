import * as vscode from 'vscode';
import { projectFolder } from '../packages';
import { ask } from './ask';
import { newProject } from './create';
import { canProve } from '../proofs';
import { sayError } from '../compiler';
import type { Session } from '../session';
import { reopenElsewhere } from './reopen';

interface Failed {
  readonly error?: {
    readonly message: string;
    readonly fix?: string;
    readonly compiler?: unknown;
  };
}

interface Said extends Failed {
  readonly lines?: readonly string[];
}

interface Cleaned extends Failed {
  readonly dir: string;
  readonly files: number;
  readonly bytes: number;
}

interface Code {
  readonly uri: string;
  readonly code: string;
}

interface DryRun extends Failed {
  readonly name?: string;
  readonly version?: string;
  readonly files?: readonly { readonly path: string; readonly size: number }[];
  readonly bytes?: number;
  readonly claims?: number;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- the name rtly replies with
  readonly claims_note?: string;
  readonly warnings?: readonly string[];
}

interface Workflow {
  readonly file: string;
  readonly text: string;
}

const openProject = async (): Promise<string | undefined> => {
  const folder = await projectFolder();
  if (folder === undefined) {
    await vscode.window.showInformationMessage('Open a folder first.');
  }
  return folder;
};

const confirmed = async (question: string, yes: string): Promise<boolean> =>
  (await vscode.window.showInformationMessage(question, { modal: true }, yes)) === yes;

// For what takes something away, with a warning sign.
const confirmedLoss = async (question: string, yes: string): Promise<boolean> =>
  (await vscode.window.showWarningMessage(question, { modal: true }, yes)) === yes;

const failed = async ({ error }: Failed): Promise<boolean> => {
  if (error === undefined) {
    return false;
  }
  await sayError([error.message, error.fix].filter(Boolean).join(' '), error.compiler);
  return true;
};

const report = async (session: Session, reply: Said | undefined): Promise<boolean> => {
  if (reply === undefined) {
    return false;
  }
  session.show(reply.lines ?? []);
  return !(await failed(reply));
};

const runDoctor = async (session: Session): Promise<void> => {
  const folder = await projectFolder();
  await report(session, await ask<Said>(session, 'doctor', folder === undefined ? {} : { folder }));
};

// A command that says lines, run in the open folder after a yes.
const afterYes = async (
  session: Session,
  { name, question, yes }: { name: string; question: string; yes: string },
): Promise<void> => {
  const folder = await openProject();
  if (folder !== undefined && (await confirmed(question, yes))) {
    await report(session, await ask<Said>(session, name, { folder }));
  }
};

// The button on an error is the yes, so it is not asked for again.
const installNow = async (session: Session): Promise<void> => {
  const folder = await openProject();
  if (folder === undefined) {
    return;
  }
  const reply = await ask<Said>(session, 'toolchainInstall', { folder });
  if (await report(session, reply)) {
    await vscode.window.showInformationMessage('The compiler is installed. Run that again.');
  }
};

const installToolchain = async (session: Session, agreed?: unknown): Promise<void> => {
  if (canProve(process.platform, process.arch)) {
    if (agreed === true) {
      await installNow(session);
      return;
    }
    await afterYes(session, {
      name: 'toolchainInstall',
      question: 'Download and install the Rattle toolchain for this folder?',
      yes: 'Install',
    });
    return;
  }
  const reopen = 'Reopen elsewhere';
  const picked = await vscode.window.showInformationMessage(
    'The Rattle compiler runs on x86-64 Linux only. Open your folder in WSL, a container or over SSH first.',
    reopen,
  );
  if (picked === reopen) {
    await reopenElsewhere();
  }
};

const pinToolchain = async (session: Session): Promise<void> => {
  const folder = await openProject();
  if (folder === undefined) {
    return;
  }
  const version = await vscode.window.showInputBox({
    title: 'Pin the toolchain in rtly.toml',
    prompt: 'Version',
  });
  if (version !== undefined && version !== '') {
    await report(session, await ask<Said>(session, 'toolchainPin', { folder, version }));
  }
};

const exportSbom = async (session: Session): Promise<void> => {
  const folder = await openProject();
  if (folder !== undefined && (await confirmed('Write sbom.cdx.json in this project?', 'Write'))) {
    await ask(session, 'sbom', { folder });
  }
};

const cleanCache = async (session: Session): Promise<void> => {
  const folder = await openProject();
  const question = "Delete every package in this machine's cache?";
  if (folder === undefined || !(await confirmedLoss(question, 'Delete'))) {
    return;
  }
  const reply = await ask<Cleaned>(session, 'cacheClean', { folder });
  if (reply !== undefined && !(await failed(reply))) {
    await vscode.window.showInformationMessage(
      `Deleted ${String(reply.files)} files, ${String(reply.bytes)} bytes, from ${reply.dir}.`,
    );
  }
};

const logIn = async (session: Session): Promise<void> => {
  if (!(await confirmed('Ask the registry and GitHub for a login code?', 'Log in'))) {
    return;
  }
  const reply = await ask<Code>(session, 'login', {});
  if (reply === undefined) {
    return;
  }
  const open = 'Open in the browser';
  const question = `Enter the code ${reply.code} at ${reply.uri}`;
  if (await confirmed(question, open)) {
    await ask(session, 'loginOpen', {});
  }
};

const logOut = async (session: Session): Promise<void> => {
  if (await confirmedLoss("Revoke this device's login?", 'Log out')) {
    await report(session, await ask<Said>(session, 'logout', {}));
  }
};

// The reply of rtly holds a count only above 0, and a note unless the version claims nothing.
const claimsOf = (claims: number, note: string): string => {
  if (claims > 0) {
    return `Claims: ${String(claims)} stated in the source.`;
  }
  return note === ''
    ? 'Claims: none, this version claims no proofs.'
    : 'Claims: known only after the build.';
};

const goingOut = ({
  name = '',
  version = '',
  files = [],
  bytes = 0,
  claims = 0,
  claims_note: note = '',
  warnings = [],
  error,
}: DryRun): string[] => [
  `Dry run of ${name} ${version}. Nothing was sent.`,
  `Files: ${String(files.length)}, ${String(bytes)} bytes`,
  ...files.map((one) => `  ${one.path} (${String(one.size)} bytes)`),
  ...(error === undefined ? [claimsOf(claims, note)] : []),
  ...warnings.map((one) => `Warning: ${one}`),
  ...(error === undefined
    ? [
        'No problem found in the files going out. Nothing was built or proved, and a failed proof or build stops the publish.',
      ]
    : []),
];

const dryRun = async (session: Session): Promise<void> => {
  const folder = await openProject();
  if (folder === undefined) {
    return;
  }
  const reply = await ask<DryRun>(session, 'dryRun', { folder });
  if (reply !== undefined) {
    session.show(goingOut(reply));
    await failed(reply);
  }
};

const setUpCi = async (session: Session): Promise<void> => {
  const folder = await openProject();
  if (folder === undefined) {
    return;
  }
  const preview = await ask<Workflow>(session, 'ciPreview', { folder });
  if (preview === undefined) {
    return;
  }
  session.show([preview.file, preview.text]);
  const question = `Write ${preview.file} and rattlery.json? The workflow is in the output.`;
  if (await confirmed(question, 'Write')) {
    await report(session, await ask<Said>(session, 'ciWrite', { folder }));
  }
};

export const projectCommands: Readonly<
  Record<string, (session: Session, argument?: unknown) => Promise<void>>
> = {
  newProject,
  runDoctor,
  installToolchain,
  pinToolchain,
  exportSbom,
  vendor: async (session) =>
    afterYes(session, {
      name: 'vendor',
      question: 'Copy the locked packages into this project?',
      yes: 'Copy',
    }),
  cleanCache,
  logIn,
  logOut,
  dryRun,
  setUpCi,
};
