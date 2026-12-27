// A new lab's make form on page stand-ins (`lab-make.tsx`): ready with the child's name alone, and nothing asked of
// speech: the lab uses the Speech service that applies where it is made.
// Run with `node --conditions=source --import @earendil-works/pi-roam/v1/testing/page --test test/lab-make.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import type { MakeState } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type LabInput, LabMake } from "../lab-make.tsx";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

it("is ready with the child's name, and asks for no address or token", async () => {
	page = await pageStandIns({ builtIns: ["things"] }, context);
	const states: MakeState<LabInput>[] = [];
	page.render(<LabMake blocked={false} onState={(state) => void states.push(state)} workspace={ids.workspace("pi")} />);
	const fields = await waitFor(() => {
		const found = document.querySelectorAll<HTMLInputElement>("input");
		assert.ok(found.length > 0, "the form's fields");
		return found;
	});
	assert.equal(states.at(-1)?.kind, "missing");
	await page.user.type(fields[0]!, "Leo");
	await waitFor(() => {
		const last = states.at(-1);
		assert.ok(last?.kind === "ready", "ready");
		assert.deepEqual(last.input, { child: "Leo", language: "de", robot: "Robo" });
	});
	assert.equal(document.querySelector("input[type=password]"), null);
});
