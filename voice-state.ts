// Whether the lab's robot can hear and speak, as the page follows it: asked of the robot at once and, while it can't,
// again every few seconds, so a voice set up meanwhile starts by itself.

import { useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import type { VoiceState } from "./contract.ts";
import type { Play } from "./robot-held.ts";

/** How often a robot without a voice is asked again. */
const AGAIN_MS = 10_000;

/**
 * The state of the voice of `play`'s robot, undefined until it answered; `lost`: the voice just ended for want of a
 * speech server, so it is asked anew.
 */
export function useVoiceState(play: Play, lost = false): VoiceState | undefined {
	const [state, setState] = useState<VoiceState | undefined>(undefined);
	const action = useAction(play);
	const run = useEffectEvent(action.overlap);
	const ready = state === "ready" && !lost;
	useEffect(() => {
		if (ready) return;
		let gone = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const ask = () =>
			void run((ctx) => play.voiceState({}, ctx)).then((answer) => {
				if (gone) return;
				if (answer.kind === "done") setState(answer.value.state);
				timer = setTimeout(ask, AGAIN_MS);
			});
		// After a loss the server may still say ready for a moment: not asked at once.
		if (lost) timer = setTimeout(ask, AGAIN_MS);
		else ask();
		return () => {
			gone = true;
			clearTimeout(timer);
		};
	}, [play, ready, lost]);
	return lost && state === "ready" ? "unset" : state;
}
