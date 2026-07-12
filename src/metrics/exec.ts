import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

/**
 * Run a command asynchronously without spawning a shell.
 *
 * Using `execFile` (not `execSync`) keeps the extension host's event loop
 * responsive — the previous synchronous implementation blocked VSCode for the
 * duration of every `ps`/`vm_stat`/`iostat` call on each collection tick.
 * No shell means no pipe/redirect parsing; callers slice/filter output in JS.
 *
 * Resolves to stdout on success, or an empty string on any failure (missing
 * binary, timeout, non-zero exit). Callers treat "" as "unavailable".
 */
export async function run(cmd: string, args: string[], timeout = 3000): Promise<string> {
  try {
    const { stdout } = await execFileAsync(cmd, args, {
      timeout,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });
    return stdout;
  } catch {
    return '';
  }
}
