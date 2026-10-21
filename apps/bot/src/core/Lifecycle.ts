import type { Logger } from "./Logger.ts";

export interface Startable {
  start(): Promise<void>;
}

export interface Stoppable {
  stop(): Promise<void>;
}

type Component = Startable | Stoppable | (Startable & Stoppable);

interface Entry {
  name: string;
  component: Partial<Startable & Stoppable>;
}

const DEFAULT_STOP_TIMEOUT_MS = 10_000;

/**
 * Starts components in the order they were added and stops them in reverse order.
 * Constructors must not do I/O; anything that connects or listens happens in `start()`.
 */
export class Lifecycle {
  private readonly entries: Entry[] = [];
  /** Components that were reached by `start()` and so must be stopped. */
  private active: Entry[] = [];
  private stopping: Promise<void> | null = null;

  constructor(
    private readonly logger: Logger,
    private readonly stopTimeoutMs = DEFAULT_STOP_TIMEOUT_MS,
  ) {}

  add(name: string, component: Component): this {
    this.entries.push({ name, component });
    return this;
  }

  /** On failure, stops what already started and rethrows. */
  async start(): Promise<void> {
    for (const entry of this.entries) {
      try {
        await entry.component.start?.();
      } catch (error) {
        this.logger.fatal({ err: error, component: entry.name }, "Failed to start");
        await this.stop();
        throw error;
      }
      this.active.push(entry);
      this.logger.debug({ component: entry.name }, "Started");
    }
  }

  /** Idempotent. A component that fails or hangs is logged and skipped. */
  stop(): Promise<void> {
    this.stopping ??= this.stopAll();
    return this.stopping;
  }

  /** Stops on SIGINT/SIGTERM, then exits 0. A second signal exits 1 immediately. */
  installSignalHandlers(exit: (code: number) => void = process.exit): void {
    const onSignal = (signal: NodeJS.Signals) => {
      if (this.stopping) {
        this.logger.warn({ signal }, "Second signal, forcing exit");
        exit(1);
        return;
      }
      this.logger.info({ signal }, "Shutting down");
      void this.stop().then(() => exit(0));
    };
    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);
  }

  private async stopAll(): Promise<void> {
    const toStop = this.active.reverse();
    this.active = [];
    for (const entry of toStop) {
      if (!entry.component.stop) continue;
      try {
        await this.withTimeout(entry.component.stop());
        this.logger.debug({ component: entry.name }, "Stopped");
      } catch (error) {
        this.logger.error({ err: error, component: entry.name }, "Failed to stop");
      }
    }
  }

  private withTimeout(promise: Promise<void>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Timed out after ${this.stopTimeoutMs}ms`)),
        this.stopTimeoutMs,
      );
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }
}
