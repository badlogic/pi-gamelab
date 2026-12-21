// For the lab's page tests: lets go of more held references at once than the page's held store lets linger, so a
// reference nothing keeps any more (no component, no call out) is released, as a page busy elsewhere would release it;
// and tells whether the page released its hold of a contract (`page.frames`: what the page sent its server).
import assert from "node:assert/strict";
import { type WorkspaceId, Workspace } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import type { PageStandIns, PageStandInsOptions } from "@earendil-works/pi-roam/v1/testing/page";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";

/** More places than the held store lets linger after a burst (32): letting them go releases the oldest left. */
const PLACES: readonly WorkspaceId[] = Array.from({ length: 40 }, (_, at) => ids.workspace(`place-${at}`));

/** Pi with the places below it: the tree a page using `pastLinger` is opened over. */
export const PLACES_TREE: NonNullable<PageStandInsOptions["tree"]> = {
	workspace: ids.workspace("pi"),
	kind: ids.kind("pi.things.pi"),
	name: "Root",
	children: PLACES.map((workspace, at) => ({ workspace, kind: ids.kind("pi.things.workspace"), name: `Place ${at}` })),
};

/**
 * Draws the places' holds in place of the page's content, then nothing: every place starts lingering in one burst, and
 * the held store releases the oldest lingering references; waits until it did.
 */
export async function pastLinger(page: PageStandIns): Promise<void> {
	page.render(<Places />);
	await waitFor(() => assert.ok(heldPlaces(page) >= PLACES.length, "every place held"));
	page.render(null);
	await waitFor(() => assert.ok(page.frames.sent().some((frame) => frame.kind === "release"), "the oldest let go"));
}

/** Whether `page` released its hold of the contract named `contract` (its first one). */
export function released(page: PageStandIns, contract: string): boolean {
	const hold = page.frames.holds().find((sent) => sent.contract === contract);
	assert.ok(hold !== undefined, `the page held ${contract}`);
	return page.frames.sent().some((frame) => frame.kind === "release" && frame.id === hold.id);
}

/** How many holds of a place the page sent. */
function heldPlaces(page: PageStandIns): number {
	return page.frames.holds().filter((sent) => sent.contract === Workspace.name).length;
}

/** Every place held, reading nothing. */
function Places() {
	return PLACES.map((workspace) => <Place key={workspace} workspace={workspace} />);
}

/** One place held while drawn. */
function Place({ workspace }: { readonly workspace: WorkspaceId }) {
	useHeld(Workspace, { workspace }, NO_READ);
	return null;
}

/** What a place's holder reads: nothing. */
const NO_READ = [] as const;
