// A controller's presses as keys (`gamepad.ts`): the script run as a game's page runs it, over a stand-in page whose
// frames the case steps.
import assert from "node:assert/strict";
import { it } from "node:test";
import { runInNewContext } from "node:vm";
import { GAMEPAD_KEYS } from "../gamepad.ts";

/** A page that ran the script, one controller connected: `keys` it got, `frame` runs one with the controller so. */
function page(id = "Xbox Wireless Controller") {
	const keys: string[] = [];
	let next: (() => void) | undefined;
	let connected = () => {};
	let pad = { id, connected: true, axes: [0, 0], buttons: [] as { pressed: boolean }[] };
	const navigator = { getGamepads: () => [null, pad] };
	runInNewContext(GAMEPAD_KEYS.replace(/^<script>|<\/script>$/g, ""), {
		navigator,
		document: { body: { dispatchEvent: (event: { type: string; code: string }) => keys.push(`${event.type} ${event.code}`) } },
		KeyboardEvent: class {
			constructor(type: string, init: object) {
				Object.assign(this, { type }, init);
			}
		},
		addEventListener: (_type: string, listener: () => void) => {
			connected = listener;
		},
		requestAnimationFrame: (step: () => void) => {
			next = step;
		},
	});
	connected();
	const frame = (axes: number[], pressed: number[] = [], on = true) => {
		const buttons = Array.from({ length: 17 }, (_, at) => ({ pressed: pressed.includes(at) }));
		pad = { id, connected: on, axes, buttons };
		const step = next;
		next = undefined;
		step?.();
		return keys.splice(0);
	};
	return { navigator, frame };
}

it("holds a key as long as the stick or button is held, and lets go when the controller leaves", () => {
	const { frame } = page();
	assert.deepEqual(frame([0.1, 0.1]), [], "a resting stick");
	assert.deepEqual(frame([-1, 0]), ["keydown ArrowLeft"]);
	assert.deepEqual(frame([-1, 0], [0]), ["keydown Space"]);
	assert.deepEqual(frame([0, 0], [0, 15]), ["keyup ArrowLeft", "keydown ArrowRight"]);
	assert.deepEqual(frame([0, 0], [], false), ["keyup Space", "keyup ArrowRight"]);
});

it("presses no keys in a game that reads the controllers itself", () => {
	const { navigator, frame } = page();
	assert.deepEqual(frame([1, 0]), ["keydown ArrowRight"]);
	navigator.getGamepads();
	assert.deepEqual(frame([1, 0]), ["keyup ArrowRight"]);
	assert.deepEqual(frame([1, 0], [0]), []);
});

// Mario, 2026-12-25: a right Joy-Con's buttons played, its stick did nothing.
it("reads a single Joy-Con's stick as held sideways, for the keys and for a game that reads it itself", () => {
	for (const id of ["Joy-Con (R) (Vendor: 057e Product: 2007)", "Nintendo Switch Right Joy-Con"]) {
		// Its rail up, the stick pushed right is the Joy-Con's up, pushed up its left.
		const { navigator, frame } = page(id);
		assert.deepEqual(frame([0, 0, 0, -1]), ["keydown ArrowRight"]);
		assert.deepEqual(frame([0, 0, -1, 0]), ["keyup ArrowRight", "keydown ArrowUp"]);
		assert.deepEqual([...navigator.getGamepads()[1]!.axes].map((axis) => axis + 0), [0, -1, 0, 0]);
	}
	const { frame } = page("Joy-Con (L)");
	assert.deepEqual(frame([0, 1, 0, 0]), ["keydown ArrowRight"]);
	assert.deepEqual(frame([1, 0, 0, 0]), ["keyup ArrowRight", "keydown ArrowUp"]);
	assert.deepEqual(frame([0, 0, 0, 0], [14]), ["keyup ArrowUp", "keydown Space"], "its four buttons walk nowhere");
	assert.deepEqual(frame([0, 0, 0, 0], [15]), ["keyup Space", "keydown KeyE"]);
	assert.deepEqual(page("Joy-Con Virtual Gamepad 1").frame([1, 0, 0, 0]), ["keydown ArrowRight"], "the app's pad is turned already");
});
