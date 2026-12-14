// The Speech service's make form on page stand-ins (`speech-parts.tsx`): a token the server refuses to stage is the
// form's line (missing, in the refusal's words), never a form waiting for good; the next edit asks again. Run with
// `node --conditions=source --import @earendil-works/p4/v1/testing/page --test test/speech-parts.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/p4/v1";
import { ids } from "@earendil-works/p4/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/p4/v1/testing/page";
import type { MakeState } from "@earendil-works/p4/v1/web";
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
		// Told three times: the token missing, waiting for its staging, then what the staging's answer makes of it.
		await waitFor(() => assert.equal(states.length, 3));
		const last = states.at(-1);
		assert.equal(last?.kind, "missing", "the refusal is the form's line");
		assert.ok(last?.kind === "missing" && /staging refused/.test(last.line), "in the refusal's words");
		await page.user.type(token, "y");
		await waitFor(() => assert.equal(stages, 2, "the next edit stages again"));
	});
});
