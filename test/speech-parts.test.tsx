// The Speech service's make form on page stand-ins (`speech-parts.tsx`): a token the server refuses to stage is the
// form's line (missing, in the refusal's words), never a form waiting for good; the next edit asks again. Run with
// `node --conditions=source --import @earendil-works/pi-roam/v1/testing/page --test test/speech-parts.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import type { MakeState } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { SpeechAttempts } from "../contract.ts";
import { SpeechMake } from "../speech-parts.tsx";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

describe("the Speech service's make form", () => {
	// Astra, milestone 4: a refused staging left the form waiting, with no words.
	it("says why a token's staging was refused, and asks again for the next edit", async () => {
		let stages = 0;
		page = await pageStandIns(
			{
				builtIns: ["things"],
				allowWarnings: "a refused staging is reported",
				serve: [
					{
						serve: (host) =>
							host.serve(
								SpeechAttempts,
								() => ({
									stage: async () => {
										stages++;
										throw new Error("staging refused");
									},
								}),
								{ admit: () => constant(allow({})) },
							),
					},
				],
			},
			context,
		);
		const states: MakeState<{ url: string; attempt: string }>[] = [];
		page.render(<SpeechMake blocked={false} onState={(state) => void states.push(state)} workspace={ids.workspace("pi")} />);
		const token = await waitFor(() => {
			const field = document.querySelector<HTMLInputElement>("input[type=password]");
			assert.ok(field !== null, "the token's field");
			return field;
		});
		await page.user.type(token, "x");
		// Told the token missing (twice under StrictMode's replayed mount), waiting for its staging, then what the
		// staging's answer makes of it.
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
			page = await pageStandIns(
				{
					builtIns: ["things"],
					allowWarnings: "a refused staging is reported",
					serve: [
						{
							serve: (host) =>
								host.serve(
									SpeechAttempts,
									() => ({
										stage: async () => {
											stages++;
											if (stages > 1) return second.promise;
											if (end === "refused") throw new Error("refused x");
											return { attempt: "attempt 1" };
										},
									}),
									{ admit: () => constant(allow({})) },
								),
						},
					],
				},
				context,
			);
			const states: MakeState<{ url: string; attempt: string }>[] = [];
			page.render(
				<SpeechMake blocked={false} onState={(state) => void states.push(state)} workspace={ids.workspace("pi")} />,
			);
			const token = await waitFor(() => {
				const field = document.querySelector<HTMLInputElement>("input[type=password]");
				assert.ok(field !== null, "the token's field");
				return field;
			});
			await page.user.type(token, "x");
			// x's first answer shown (by what it says, not by how many states came: StrictMode's replayed mount tells
			// one more).
			await waitFor(() => {
				const last = states.at(-1);
				assert.ok(
					end === "refused"
						? last?.kind === "missing" && /refused x/.test(last.line)
						: last?.kind === "ready" && last.input.attempt === "attempt 1",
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
				assert.ok(last?.kind === "ready" && last.input.attempt === "attempt 2");
			});
			assert.equal(whileOut?.kind, "waiting", "the earlier answer for x never shows");
		});
	}
});
