import vm from "node:vm";
import { Innertube, Log, Platform, UniversalCache } from "youtubei.js";
import type { Logger } from "../../../core/Logger.ts";
import { proxyFetch } from "../../../core/proxyFetch.ts";

export interface InnertubeOptions {
  poToken?: string | undefined;
  visitorData?: string | undefined;
  proxyUrl?: string | undefined;
}

const EVAL_TIMEOUT_MS = 2_000;

/**
 * youtubei.js ships no JS evaluator: deciphering stream URLs (signature + `n` param) needs one.
 * The script is YouTube's player code, i.e. remote code, so it runs in an empty `vm` context
 * (no process/require/fetch) with a timeout instead of `new Function` in our own globals.
 * The library hands us a function *body* that ends in `return process(n, sp, sig)`.
 */
function installSandboxedEvaluator(): void {
  Platform.shim.eval = (data) =>
    vm.runInNewContext(
      `(function () {\n${data.output}\n})()`,
      { URL, URLSearchParams },
      { timeout: EVAL_TIMEOUT_MS },
    );
}

/**
 * One shared Innertube session for search, metadata and streams. Created lazily; call `reset()`
 * after errors that suggest a stale session (player/cipher changes) to get a fresh one.
 */
export class InnertubeProvider {
  private instance: Promise<Innertube> | null = null;
  /** Stream URLs are bound to the IP that asked for them, so their readers need the same proxy. */
  readonly proxyUrl: string | undefined;
  readonly fetch: typeof fetch;

  constructor(
    private readonly options: InnertubeOptions,
    private readonly logger: Logger,
  ) {
    this.proxyUrl = options.proxyUrl;
    this.fetch = proxyFetch(options.proxyUrl);
    installSandboxedEvaluator();
    // Its parser logs full stack traces for every unknown node type; that's noise for us.
    Log.setLevel(Log.Level.ERROR);
  }

  get(): Promise<Innertube> {
    this.instance ??= this.create().catch((error: unknown) => {
      this.instance = null;
      throw error;
    });
    return this.instance;
  }

  reset(): void {
    this.logger.info("Resetting the youtubei.js session");
    this.instance = null;
  }

  private async create(): Promise<Innertube> {
    const started = performance.now();
    const innertube = await Innertube.create({
      cache: new UniversalCache(false),
      retrieve_player: true,
      fetch: this.fetch,
      ...(this.options.poToken ? { po_token: this.options.poToken } : {}),
      ...(this.options.visitorData ? { visitor_data: this.options.visitorData } : {}),
    });
    this.logger.info(
      {
        playerId: innertube.session.player?.player_id,
        poToken: Boolean(this.options.poToken),
        proxy: Boolean(this.proxyUrl),
        ms: Math.round(performance.now() - started),
      },
      "youtubei.js session ready",
    );
    return innertube;
  }
}
