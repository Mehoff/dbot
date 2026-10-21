/**
 * Child processes (ffmpeg, yt-dlp) go through this interface, so the Bun-specific spawning lives
 * in one class and tests can fake it.
 */
export interface SpawnOptions {
  /** A stream piped into the child's stdin, or nothing. */
  stdin?: ReadableStream<Uint8Array>;
  /** "pipe" must be consumed or the child blocks once the OS buffer fills. Default "ignore". */
  stderr?: "pipe" | "ignore";
}

export interface ChildProcessHandle {
  readonly pid: number;
  readonly stdout: ReadableStream<Uint8Array>;
  /** Only set when spawned with `stderr: "pipe"`. */
  readonly stderr: ReadableStream<Uint8Array> | null;
  /** Resolves with the exit code once the process is gone (non-zero when killed). */
  readonly exited: Promise<number>;
  readonly hasExited: boolean;
  kill(): void;
}

export interface RunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ProcessRunner {
  spawn(command: string, args: string[], options?: SpawnOptions): ChildProcessHandle;
  /** Runs to completion and collects output. Killed on abort/timeout (exitCode is then non-zero). */
  run(command: string, args: string[], options?: RunOptions): Promise<RunResult>;
}

export class BunProcessRunner implements ProcessRunner {
  spawn(command: string, args: string[], options: SpawnOptions = {}): ChildProcessHandle {
    const proc = Bun.spawn([command, ...args], {
      stdin: options.stdin ?? "ignore",
      stdout: "pipe",
      stderr: options.stderr ?? "ignore",
    });
    let hasExited = false;
    const exited = proc.exited.then((code) => {
      hasExited = true;
      return code;
    });
    return {
      pid: proc.pid,
      stdout: proc.stdout,
      stderr: options.stderr === "pipe" ? (proc.stderr as ReadableStream<Uint8Array>) : null,
      exited,
      get hasExited() {
        return hasExited;
      },
      kill: () => {
        if (!hasExited) proc.kill();
      },
    };
  }

  async run(command: string, args: string[], options: RunOptions = {}): Promise<RunResult> {
    const proc = Bun.spawn([command, ...args], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      signal: options.signal,
      timeout: options.timeoutMs,
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { exitCode, stdout, stderr };
  }
}

/** Reads a stream to the end, keeping only the last `maxChars` characters (for error messages). */
export async function readTail(
  stream: ReadableStream<Uint8Array>,
  maxChars = 2000,
): Promise<string> {
  const decoder = new TextDecoder();
  let tail = "";
  for await (const chunk of stream) {
    tail = (tail + decoder.decode(chunk, { stream: true })).slice(-maxChars);
  }
  return tail.trim();
}
