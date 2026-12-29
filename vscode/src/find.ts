import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import semver from 'semver';

export interface Rtly {
  readonly path: string;
  readonly version: string;
  readonly source: 'setting' | 'path' | 'bundled';
  readonly olderThan?: string;
}

export type Search = { readonly rtly: Rtly } | { readonly reason: string };

export interface Places {
  readonly setting: string;
  readonly searchPath: string;
  readonly windows: boolean;
  readonly extensionDir: string;
}

const probeTimeout = 10_000;

const output = async (program: string, args: readonly string[]): Promise<string | undefined> =>
  new Promise((resolve) => {
    execFile(program, args, { windowsHide: true, timeout: probeTimeout }, (error, stdout) => {
      resolve(error === null ? stdout : undefined);
    });
  });

const versionOf = async (program: string): Promise<string | undefined> => {
  const said = await output(program, ['version']);
  return /^rtly v?(?<version>\S+)/u.exec(said ?? '')?.groups?.['version'];
};

const serves = async (program: string): Promise<boolean> =>
  (await output(program, ['help', 'lsp'])) !== undefined;

const older = (version: string, than: string | undefined): boolean =>
  than !== undefined && semver.valid(version) !== null && semver.lt(version, than);

export const executable = (windows: boolean): string => (windows ? 'rtly.exe' : 'rtly');

const onPath = (places: Places): string | undefined =>
  places.searchPath
    .split(places.windows ? ';' : ':')
    .filter((dir) => path.isAbsolute(dir))
    .map((dir) => path.join(dir, executable(places.windows)))
    .find((file) => existsSync(file));

const bundledVersion = (dir: string): string | undefined => {
  const file = path.join(dir, 'bin', 'version');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().replace(/^v/u, '') : undefined;
};

const chosen = async (program: string, bundled: string | undefined): Promise<Search> => {
  const version = await versionOf(program);
  if (version === undefined || !(await serves(program))) {
    return {
      reason: `rattlery.path is ${program}, which is not an rtly that serves editors. Update it with "rtly self update" or clear the setting.`,
    };
  }
  const found: Rtly = { path: program, version, source: 'setting' };
  return older(version, bundled) && bundled !== undefined
    ? { rtly: { ...found, olderThan: bundled } }
    : { rtly: found };
};

const newEnough = async (
  program: string,
  bundled: string | undefined,
): Promise<Rtly | undefined> => {
  const version = await versionOf(program);
  if (version === undefined || older(version, bundled) || !(await serves(program))) {
    return undefined;
  }
  return { path: program, version, source: 'path' };
};

const none = (installed: string | undefined): Search => ({
  reason:
    installed === undefined
      ? 'This package has no rtly for your system and none is on PATH. Install it from https://rattlery.dev or set rattlery.path.'
      : `This package has no rtly for your system, and ${installed} does not serve editors. Update it with "rtly self update".`,
});

const own = (places: Places, bundled: string | undefined): Rtly | undefined => {
  const file = path.join(places.extensionDir, 'bin', executable(places.windows));
  return bundled !== undefined && existsSync(file)
    ? { path: file, version: bundled, source: 'bundled' }
    : undefined;
};

export const findRtly = async (places: Places): Promise<Search> => {
  const bundled = bundledVersion(places.extensionDir);
  if (places.setting !== '') {
    return chosen(places.setting, bundled);
  }
  const installed = onPath(places);
  const usable = installed === undefined ? undefined : await newEnough(installed, bundled);
  const rtly = usable ?? own(places, bundled);
  return rtly === undefined ? none(installed) : { rtly };
};
