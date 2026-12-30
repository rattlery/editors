import { execFile } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
import type { ListReply } from './contract';
import { environment } from './session';

const listTimeout = 30_000;

const isListReply = (value: unknown): value is ListReply =>
  typeof value === 'object' && value !== null;

// The server has no command that lists, so rtly runs as a program in the project folder.
export const list = async (program: string, folder: string): Promise<ListReply> => {
  const chosen = vscode.Uri.parse(folder).fsPath;
  const directory = statSync(chosen).isDirectory() ? chosen : path.dirname(chosen);
  return new Promise((resolve, reject) => {
    execFile(
      program,
      ['list', '--json'],
      {
        cwd: directory,
        env: { ...process.env, ...environment() },
        windowsHide: true,
        timeout: listTimeout,
      },
      (error, stdout) => {
        try {
          const reply: unknown = JSON.parse(stdout);
          if (isListReply(reply)) {
            resolve(reply);
          } else {
            reject(error ?? new Error('rtly list gave no answer'));
          }
        } catch {
          reject(error ?? new Error('rtly list gave no answer'));
        }
      },
    );
  });
};
