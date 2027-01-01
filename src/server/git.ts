import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Starting Git takes around 0.1 s on Windows, so this starts it as rarely as it can. */
export class Git {
  readonly dir: string;
  private dirs: { own: string; common: string } | undefined;

  constructor(dir: string) {
    this.dir = dir;
  }

  run(args: string[], input = ''): string {
    try {
      return execFileSync('git', args, {
        cwd: this.dir,
        input,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      const stderr = (error as { stderr?: string }).stderr?.trim();
      throw new Error(`git ${args[0]} failed: ${stderr || (error as Error).message}`);
    }
  }

  /** True when `dir` itself is the top of a repository, not a folder inside another one. */
  isRoot(): boolean {
    try {
      const [up, own, common] = this.run(['rev-parse', '--show-cdup', '--absolute-git-dir', '--git-common-dir']).split(/\r?\n/);
      if (up !== '' || !own || !common) return false;
      this.dirs = { own, common: resolve(this.dir, common) };
      return true;
    } catch {
      return false;
    }
  }

  init(): void {
    this.run(['init', '-b', 'main']);
  }

  /** Names of the tags below `folder`, without that prefix. */
  tags(folder: string): string[] {
    const { common } = this.located();
    const prefix = `refs/tags/${folder}/`;
    if (existsSync(join(common, 'reftable'))) {
      return this.run(['for-each-ref', '--format=%(refname)', prefix]).split(/\r?\n/).filter(Boolean).map((ref) => ref.slice(prefix.length));
    }
    const loose = join(common, 'refs', 'tags', folder);
    const packed = join(common, 'packed-refs');
    const names = new Set(existsSync(loose) ? readdirSync(loose) : []);
    if (existsSync(packed)) {
      for (const line of readFileSync(packed, 'utf8').split('\n')) {
        const ref = line.split(' ')[1];
        if (ref?.startsWith(prefix)) names.add(ref.slice(prefix.length));
      }
    }
    return [...names].filter((name) => !name.endsWith('.lock'));
  }

  read(ref: string, path: string): string {
    return this.run(['show', `${ref}:${path}`]);
  }

  deleteTag(tag: string): void {
    this.run(['tag', '-d', tag]);
  }

  /**
   * Commits exactly `files` on top of the current branch and tags the commit. It never touches the
   * working tree, so the human's newer draft stays as it is, and it leaves other staged work alone.
   */
  commit(files: Record<string, string>, message: string, tag: string): void {
    const branch = /^ref: (.+)/.exec(readFileSync(join(this.located().own, 'HEAD'), 'utf8'))?.[1]?.trim();
    if (!branch) throw new Error('No branch is checked out. Switch to one first, for example: git switch main');
    const data = (text: string) => `data ${Buffer.byteLength(text)}\n${text}\n`;
    const parent = this.run(['for-each-ref', '--format=%(objectname)', branch]).trim();
    this.run(['fast-import', '--quiet'], [
      `commit ${branch}\nmark :1\ncommitter ${this.run(['var', 'GIT_COMMITTER_IDENT']).trim()}\n${data(message)}`,
      parent && `from ${parent}\n`,
      ...Object.entries(files).map(([path, content]) => `M 100644 inline ${path}\n${data(content)}`),
      `reset refs/tags/${tag}\nfrom :1\n\ndone\n`,
    ].join(''));
    this.run(['reset', '-q', '--', ...Object.keys(files)]);
  }

  private located(): { own: string; common: string } {
    if (!this.dirs && !this.isRoot()) throw new Error(`${this.dir} is not the top of a Git repository.`);
    return this.dirs!;
  }
}
