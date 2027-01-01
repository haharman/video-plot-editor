import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export class Git {
  readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
  }

  run(args: string[], options: { input?: string; env?: Record<string, string> } = {}): string {
    try {
      return execFileSync('git', args, {
        cwd: this.dir,
        input: options.input ?? '',
        env: { ...process.env, ...options.env },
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

  private ok(args: string[]): string | null {
    try {
      return this.run(args).trim();
    } catch {
      return null;
    }
  }

  /** True when `dir` itself is the top of a repository, not a folder inside another one. */
  isRoot(): boolean {
    return this.ok(['rev-parse', '--show-cdup']) === '';
  }

  init(): void {
    this.run(['init', '-b', 'main']);
  }

  tags(pattern: string): string[] {
    return this.run(['tag', '--list', pattern]).split('\n').filter(Boolean);
  }

  read(ref: string, path: string): string {
    return this.run(['show', `${ref}:${path}`]);
  }

  deleteTag(tag: string): void {
    this.run(['tag', '-d', tag]);
  }

  /**
   * Commits exactly `files` on top of HEAD and tags the commit. It never touches the working tree,
   * so the human's newer draft stays as it is, and it leaves anything else they staged alone.
   */
  commit(files: Record<string, string>, message: string, tag: string): void {
    const head = this.ok(['rev-parse', '--verify', '-q', 'HEAD']);
    const env = { GIT_INDEX_FILE: join(this.run(['rev-parse', '--absolute-git-dir']).trim(), 'plot-index') };
    this.run(head ? ['read-tree', head] : ['read-tree', '--empty'], { env });
    const entries = Object.entries(files).map(
      ([path, content]) => `100644,${this.run(['hash-object', '-w', '--stdin'], { input: content }).trim()},${path}`,
    );
    for (const entry of entries) this.run(['update-index', '--add', '--cacheinfo', entry], { env });
    const tree = this.run(['write-tree'], { env }).trim();
    const commit = this.run(['commit-tree', tree, ...(head ? ['-p', head] : []), '-m', message]).trim();
    this.run(['tag', tag, commit]);
    this.run(['update-ref', 'HEAD', commit, ...(head ? [head] : [])]);
    for (const entry of entries) this.run(['update-index', '--add', '--cacheinfo', entry]);
  }
}
