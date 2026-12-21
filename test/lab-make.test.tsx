// A new lab's make form on page stand-ins (`lab-make.tsx`, its speech rows from `speech-parts.tsx`): without a token it
// is ready with the address alone; a token is staged and its handle is the input's; a token the server refuses to
// stage is the form's line (missing, in the refusal's words), never a form waiting for good; the next edit asks again.
// Run with `node --conditions=source --import @earendil-works/pi-roam/v1/testing/page --test test/lab-make.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import type { MakeState } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { DEFAULT_SPEECH_URL, SpeechAttempts } from "../contract.ts";
import { type LabInput, LabMake } from "../lab-make.tsx";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

/** The form rendered, its states pushed to `states`, the child's name typed in: answers the token's field. */
async function rendered(on: PageStandIns, states: MakeState<LabInput>[]): Promise<HTMLInputElement> {
	on.render(<LabMake blocked={false} onState={(state) => void states.push(state)} workspace={ids.workspace("pi")} />);
	const fields = await waitFor(() => {
		const found = document.querySelectorAll<HTMLInputElement>("input");
		assert.ok(found.length > 0, "the form's fields");
		return found;
	});
	await on.user.type(fields[0]!, "Leo");
	const token = document.querySelector<HTMLInputElement>("input[type=password]");
	assert.ok(token !== null, "the token's field");
	return token;
}

/** A page whose staging answers with `stage`. */
async function staging(stage: () => Promise<{ attempt: string }>, warnings?: string): Promise<PageStandIns> {
	return await pageStandIns(
		{
			builtIns: ["things"],
			...(warnings === undefined ? {} : { allowWarnings: warnings }),
			serve: [{ serve: (host) => host.serve(SpeechAttempts, () => ({ stage }), { admit: () => constant(allow({})) }) }],
		},
		context,
	);
}

describe("the lab's make form", () => {
	it("is ready without a token: the speech service's address alone, no staging", async () => {
		let stages = 0;
		page = await staging(async () => {
			stages++;
			return { attempt: "a" };
		});
		const states: MakeState<LabInput>[] = [];
		await rendered(page, states);
		await waitFor(() => {
			const last = states.at(-1);
			assert.ok(last?.kind === "ready", "ready");
			assert.deepEqual(last.input, { child: "Leo", language: "de", robot: "Robo", speechUrl: DEFAULT_SPEECH_URL });
		});
		assert.equal(stages, 0, "nothing staged");
	});

	it("stages a token and gives its handle, never the token", async () => {
		page = await staging(async () => ({ attempt: "attempt 1" }));
		const states: MakeState<LabInput>[] = [];
		await page.user.type(await rendered(page, states), "sk-1");
		await waitFor(() => {
			const last = states.at(-1);
			assert.ok(last?.kind === "ready" && last.input.speechAttempt === "attempt 1", "the handle is the input's");
		});
		assert.ok(!JSON.stringify(states).includes("sk-1"), "no state holds the token");
	});

	// Astra, milestone 4: a refused staging left the form waiting, with no words.
	it("says why a token's staging was refused, and asks again for the next edit", async () => {
		let stages = 0;
		page = await staging(async () => {
			stages++;
			throw new Error("staging refused");
		}, "a refused staging is reported");
		const states: MakeState<LabInput>[] = [];
		const token = await rendered(page, states);
		await page.user.type(token, "x");
		// Ready without a token, waiting for its staging, then what the staging's answer makes of it.
		await waitFor(() => assert.equal(states.at(-2)?.kind, "waiting", "waited for the staging"));
		const last = states.at(-1);
		assert.equal(last?.kind, "missing", "the refusal is the form's line");
		assert.ok(last?.kind === "missing" && /staging refused/.test(last.line), "in the refusal's words");
		await page.user.type(token, "y");
		await waitFor(() => assert.equal(stages, 2, "the next edit stages again"));
	});

	// Astra, milestone 5: typing back to an earlier token showed that token's earlier answer (a refusal, or a single-use
	// attempt already gone) while its new staging was still out.
	for (const end of ["refused", "staged"] as const) {
		it(`waits for the new staging after an edit back to an earlier token, never its earlier ${end} answer`, async () => {
			let stages = 0;
			const second = Promise.withResolvers<{ attempt: string }>();
			page = await staging(async () => {
				stages++;
				if (stages > 1) return second.promise;
				if (end === "refused") throw new Error("refused x");
				return { attempt: "attempt 1" };
			}, "a refused staging is reported");
			const states: MakeState<LabInput>[] = [];
			const token = await rendered(page, states);
			await page.user.type(token, "x");
			// x's first answer shown (by what it says, not by how many states came: StrictMode's replayed mount tells
			// one more).
			await waitFor(() => {
				const last = states.at(-1);
				assert.ok(
					end === "refused"
						? last?.kind === "missing" && /refused x/.test(last.line)
						: last?.kind === "ready" && last.input.speechAttempt === "attempt 1",
					"x's first answer shown",
				);
			});
			// Typed and taken back within the pause: x again, a new staging of it asked.
			await page.user.type(token, "y{Backspace}");
			await waitFor(() => assert.equal(stages, 2, "x staged again"));
			const whileOut = states.at(-1);
			second.resolve({ attempt: "attempt 2" });
			await waitFor(() => {
				const last = states.at(-1);
				assert.ok(last?.kind === "ready" && last.input.speechAttempt === "attempt 2");
			});
			assert.equal(whileOut?.kind, "waiting", "the earlier answer for x never shows");
		});
	}
});
