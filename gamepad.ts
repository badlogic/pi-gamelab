// A game controller plays a game made for a keyboard: the script each game's page starts with (`server.ts`) presses the
// keys a controller stands for. The left stick and the D-pad are the arrow keys, the lower face buttons (0, 1: A and B
// change places between makers) and the shoulders Space, the upper ones (2, 3) E, the middle ones (8, 9) Enter. A game
// that reads the controllers itself (`navigator.getGamepads`) gets no keys from here, so nothing counts twice.
// A single Joy-Con is held sideways, its rail up, while its driver (Linux's hid-nintendo) reports its stick as held
// upright, the right one's as the second stick, and the left one's four buttons as a D-pad: the game, too, reads the
// stick turned, as the first stick, and the four buttons as face buttons (0 to 3) where they lie. Every controller
// presses the same keys: a game for several players reads the controllers itself (the builder's instructions,
// `worker.ts`).

/** The script, run before the game's own. */
export const GAMEPAD_KEYS = `<script>(() => {
	const KEYS = {
		ArrowUp: ["ArrowUp", 38], ArrowDown: ["ArrowDown", 40], ArrowLeft: ["ArrowLeft", 37], ArrowRight: ["ArrowRight", 39],
		Space: [" ", 32], KeyE: ["e", 69], Enter: ["Enter", 13],
	};
	const BUTTONS = ["Space", "Space", "KeyE", "KeyE", "Space", "Space", "Space", "Space", "Enter", "Enter", , , "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
	const raw = navigator.getGamepads?.bind(navigator);
	if (raw === undefined) return;
	const RIGHT = /057e.*2007|right joy-?con|joy-?con \\(r\\)/i;
	const LEFT = /057e.*2006|left joy-?con|joy-?con \\(l\\)/i;
	const sideways = (pad) => {
		if (!pad) return pad;
		const [x = 0, y = 0, x2 = 0, y2 = 0] = pad.axes;
		const axes = RIGHT.test(pad.id) ? [-y2, x2, 0, 0] : LEFT.test(pad.id) ? [y, -x, 0, 0] : undefined;
		if (axes === undefined) return pad;
		const { id, index, connected, mapping, timestamp, vibrationActuator } = pad;
		const buttons = [...pad.buttons];
		if (LEFT.test(id) && buttons.length > 15) {
			// Sideways its left button lies at the bottom, down at the right, up at the left, right at the top.
			[buttons[0], buttons[1], buttons[2], buttons[3]] = [buttons[14], buttons[13], buttons[12], buttons[15]];
			buttons.fill({ pressed: false, touched: false, value: 0 }, 12, 16);
		}
		return { id, index, connected, mapping, timestamp, buttons, vibrationActuator, axes };
	};
	const read = () => [...raw()].map(sideways);
	let own = false;
	navigator.getGamepads = () => { own = true; return read(); };
	let down = new Set();
	let running = false;
	const press = (type, code) => {
		const [key, keyCode] = KEYS[code];
		(document.activeElement ?? document.body ?? document).dispatchEvent(new KeyboardEvent(type, { key, code, keyCode, which: keyCode, bubbles: true, cancelable: true }));
	};
	const step = () => {
		const pads = read().filter((pad) => pad?.connected);
		const now = new Set();
		if (!own) for (const pad of pads) {
			const [x = 0, y = 0] = pad.axes;
			if (x < -0.5) now.add("ArrowLeft");
			if (x > 0.5) now.add("ArrowRight");
			if (y < -0.5) now.add("ArrowUp");
			if (y > 0.5) now.add("ArrowDown");
			pad.buttons.forEach((button, at) => { if (button.pressed && BUTTONS[at] !== undefined) now.add(BUTTONS[at]); });
		}
		const before = down;
		down = now;
		for (const code of before) if (!now.has(code)) press("keyup", code);
		for (const code of now) if (!before.has(code)) press("keydown", code);
		running = !own && pads.length > 0;
		if (running) requestAnimationFrame(step);
	};
	addEventListener("gamepadconnected", () => {
		if (running || own) return;
		running = true;
		requestAnimationFrame(step);
	});
})();</script>`;
