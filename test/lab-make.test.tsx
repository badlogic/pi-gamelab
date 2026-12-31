// A new lab's make form (`lab-make.tsx`): ready with the child's name alone, and nothing asked of speech.
import assert from "node:assert/strict";
import { it } from "node:test";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import type { MakeState } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type LabInput, LabMake } from "../lab-make.tsx";

it("is ready with the child's name, and asks for no address or token", async () => {
	const page = await componentPage();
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
