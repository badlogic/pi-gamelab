// The autosaving text row on page stand-ins: typing saves 800 ms after the last keystroke, never earlier, also when the
// parent renders it again with new callbacks; a secret field saves only on Enter or leaving it; a commit saves once,
// also when Enter and leaving the field come while its save is out; a later text committed while a save is out saves
// too, a text typed back to the stored value included, and an earlier save landing meanwhile never puts its text back.
// Run with `node --conditions=source --import @earendil-works/pi-roam/v1/testing/page --test test/autosave-row.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type Context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useEffect, useState } from "react";
import { AutosaveRow } from "../autosave-row.tsx";

/** The values saved, in order; each save takes `SAVE_TAKES` ms. */
let saves: string[];

const SAVE_TAKES = 100;

/** A save of `text`: recorded, answered after a while (so a commit can come while it is out). */
async function save(text: string, _ctx: Context): Promise<void> {
	saves.push(text);
	await new Promise((resolve) => setTimeout(resolve, SAVE_TAKES));
}

/** The row under a parent that renders it again every 50 ms with new callbacks, as a parent's render does. */
function Parent({ secret = false }: { readonly secret?: boolean }) {
	const [, rerender] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => rerender((n) => n + 1), 50);
		return () => clearInterval(timer);
	}, []);
	return (
		<>
			<AutosaveRow
				check={(text) => (text.length > 40 ? "too long" : undefined)}
				label="Robot"
				normalize={(text) => text.trim()}
				save={(text, ctx) => save(text, ctx)}
				secret={secret}
				value=""
			/>
			<button type="button">elsewhere</button>
		</>
	);
}

/** Waits `ms` milliseconds. */
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let page: PageStandIns;
beforeEach(async () => {
	saves = [];
	page = await pageStandIns({ builtIns: ["things"] }, context);
});
afterEach(() => page.close(context));

describe("a text row", () => {
	it("saves 800 ms after the last keystroke, not before, once", async () => {
		page.render(<Parent />);
		await page.user.type(await page.screen.findByLabelText("Robot"), "Robo");
		await pause(500);
		assert.deepEqual(saves, []);
		await waitFor(() => assert.deepEqual(saves, ["Robo"]), { timeout: 2000 });
		// Leaving the field after the save: nothing new to save.
		await page.user.click(page.screen.getByRole("button", { name: "elsewhere" }));
		await pause(SAVE_TAKES * 2);
		assert.deepEqual(saves, ["Robo"]);
		assert.deepEqual(page.errors, []);
	});

	it("saves once when Enter and leaving the field come while the save is out", async () => {
		page.render(<Parent />);
		await page.user.type(await page.screen.findByLabelText("Robot"), "Robo{Enter}");
		await page.user.click(page.screen.getByRole("button", { name: "elsewhere" }));
		await pause(1200);
		assert.deepEqual(saves, ["Robo"]);
		assert.deepEqual(page.errors, []);
	});
});

// ERNDL-1793: the row's saves overlap (`overlap`): a later text never waits on the save that is out, nor is dropped.
describe("a text committed while the last one's save is out", () => {
	/** The row over the stored `value`, its first save held until `first` resolves, the others answered at once. */
	function held(value: string, first: Promise<void>) {
		const sent: string[] = [];
		page.render(
			<AutosaveRow
				label="Robot"
				save={async (text) => {
					sent.push(text);
					if (sent.length === 1) await first;
				}}
				value={value}
			/>,
		);
		return sent;
	}

	it("saves too, after it: nothing typed is lost", async () => {
		const first = Promise.withResolvers<void>();
		const sent = held("", first.promise);
		const field = await page.screen.findByLabelText("Robot");
		try {
			await page.user.type(field, "Robo{Enter}");
			await waitFor(() => assert.deepEqual(sent, ["Robo"]));
			await page.user.type(field, "t{Enter}");
			await waitFor(() => assert.deepEqual(sent, ["Robo", "Robot"], "the second save went with the first still out"));
		} finally {
			first.resolve();
		}
		assert.deepEqual(page.errors, []);
	});

	// Astra, ERNDL-1793 round 1: typed back to the stored text while another was on its way, the revert was dropped.
	it("saves a text typed back to the stored value while another is on its way (a revert)", async () => {
		const first = Promise.withResolvers<void>();
		const sent = held("Robo", first.promise);
		const field = await page.screen.findByLabelText("Robot");
		try {
			await page.user.type(field, "t{Enter}");
			await waitFor(() => assert.deepEqual(sent, ["Robot"]));
			await page.user.keyboard("{Backspace}{Enter}");
			await waitFor(() => assert.deepEqual(sent, ["Robot", "Robo"], "the revert went, after the first"));
		} finally {
			first.resolve();
		}
		assert.deepEqual(page.errors, []);
	});
});

// Astra, ERNDL-1793 round 2: an earlier save landing (its value fed back) while a revert was out put its text back in the
// field, and leaving saved it again.
describe("an earlier save landing while a newer one is out", () => {
	it("leaves the field on the newer text, and leaving saves nothing again", async () => {
		const answers = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
		const sent: string[] = [];
		// Resolved by the parent's cleanup, in the pass that runs the row's (its unmount commits what is typed).
		const left = Promise.withResolvers<void>();
		/** The row under a parent that stores each saved text as the row's value once its save lands. */
		function Stored() {
			const [value, setValue] = useState("Robo");
			useEffect(() => () => left.resolve(), []);
			return (
				<>
					<AutosaveRow
						label="Robot"
						save={async (text) => {
							const wait = answers[sent.length];
							sent.push(text);
							await wait?.promise;
							setValue(text);
						}}
						value={value}
					/>
					<button type="button">elsewhere</button>
					<p data-stored="">{value}</p>
				</>
			);
		}
		page.render(<Stored />);
		const field = (await page.screen.findByLabelText("Robot")) as HTMLInputElement;
		try {
			await page.user.type(field, "t{Enter}");
			await waitFor(() => assert.deepEqual(sent, ["Robot"]));
			await page.user.keyboard("{Backspace}{Enter}");
			await page.user.click(page.screen.getByRole("button", { name: "elsewhere" }));
			await waitFor(() => assert.deepEqual(sent, ["Robot", "Robo"]));
			answers[0]!.resolve();
			await waitFor(() => assert.equal(document.querySelector("[data-stored]")?.textContent, "Robot"));
			// A press elsewhere: the effect that follows the stored value has run and drawn before the field is read.
			await page.user.click(page.screen.getByRole("button", { name: "elsewhere" }));
			assert.equal(field.value, "Robo", "the field keeps the newer text");
			page.render(<p>away</p>);
			await left.promise;
			assert.deepEqual(sent, ["Robot", "Robo"], "leaving saved nothing again");
		} finally {
			answers[1]!.resolve();
		}
		assert.deepEqual(page.errors, []);
	});
});

describe("a secret row", () => {
	it("saves only on Enter, never while typing", async () => {
		page.render(<Parent secret />);
		await page.user.type(await page.screen.findByLabelText("Robot"), "sk-123");
		await pause(1200);
		assert.deepEqual(saves, []);
		await page.user.keyboard("{Enter}");
		await waitFor(() => assert.deepEqual(saves, ["sk-123"]));
		assert.deepEqual(page.errors, []);
	});

	it("saves only on leaving the field, never while typing", async () => {
		page.render(<Parent secret />);
		await page.user.type(await page.screen.findByLabelText("Robot"), "sk-456");
		await pause(1200);
		assert.deepEqual(saves, []);
		await page.user.click(page.screen.getByRole("button", { name: "elsewhere" }));
		await waitFor(() => assert.deepEqual(saves, ["sk-456"]));
		assert.deepEqual(page.errors, []);
	});
});
