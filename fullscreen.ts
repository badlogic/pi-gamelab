// The child's screen in the browser's full screen: no tabs or address bar to press by accident. A browser allows it
// only after a press, so it starts with the press that opened the screen ("View as child"), else with the first tap on
// it; a tap after the child left it by accident (a swipe, Escape) brings it back.

import { useEffect } from "react";

/**
 * Keeps the page in full screen while the calling component is mounted, from the first press on; a press inside
 * `except` (a selector: the way out) doesn't start it. Does nothing where the browser has none (an iPhone, a frame that
 * may not).
 */
export function useFullscreen(except: string): void {
	useEffect(() => {
		if (!document.fullscreenEnabled) return;
		let gone = false;
		const leave = () => {
			if (document.fullscreenElement !== null) void document.exitFullscreen().catch(() => {});
		};
		const enter = () => {
			if (document.fullscreenElement !== null) return;
			// Refused without a press the browser counts: the next tap asks again. Granted after the screen's end: left again.
			void document.documentElement.requestFullscreen({ navigationUI: "hide" }).then(
				() => gone && leave(),
				() => {},
			);
		};
		const onClick = (event: MouseEvent) => {
			if (event.target instanceof Element && event.target.closest(except) !== null) return;
			enter();
		};
		// The press that opened the screen may still count.
		if (navigator.userActivation?.isActive) enter();
		addEventListener("click", onClick);
		return () => {
			gone = true;
			removeEventListener("click", onClick);
			leave();
		};
	}, [except]);
}
