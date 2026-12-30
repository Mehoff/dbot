import type { PlayerView } from "./playerState";
import type { RunAction } from "./usePlayerActions";

/** Runs `then` in voice: directly, or after the channel picker (then with the picked id). */
export type WithChannel = (
  title: string,
  then: (voiceChannelId: string | undefined) => void,
) => void;

/** The play/pause button, on the deck and in the mini player. */
export function togglePlay(view: PlayerView, run: RunAction, withChannel: WithChannel): void {
  const status = view.snapshot?.status;
  if (status === "playing") {
    void run({ type: "pause" }, (v) => patchStatus(v, "paused"));
  } else if (status === "paused") {
    void run({ type: "resume" }, (v) => patchStatus(v, "playing"));
  } else {
    // A kept queue: join first when the bot isn't in voice, then start it.
    withChannel("Resume the queue in…", async (voiceChannelId) => {
      if (voiceChannelId && !(await run({ type: "join", voiceChannelId }))) return;
      await run({ type: "resume" });
    });
  }
}

function patchStatus(view: PlayerView, status: "playing" | "paused"): PlayerView {
  return view.snapshot ? { ...view, snapshot: { ...view.snapshot, status } } : view;
}
