// The child's screen in full screen (`fullscreen.ts`): from the first tap, again after the child left it, and over with
// the screen; the parent's way back doesn't start it.
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { useFullscreen } from "../fullscreen.ts";

function Screen() {
	useFullscreen("[data-out]");
	return (
		<>
			<button type="button">Robot</button>
			<button data-out="" type="button">
				Out
			</button>
		</>
	);
}

/** Waits until the page is in full screen, or out of it. */
async function fullscreen(on: boolean): Promise<void> {
	// The event of the change before may come late: look again after each.
	while ((document.fullscreenElement !== null) !== on)
		await new Promise((resolve) => document.addEventListener("fullscreenchange", resolve, { once: true }));
}

it("fills the screen from a tap on, again after it was left, and ends with the child's screen", async () => {
	const page = await componentPage({ as: "participant" });
	page.render(<Screen />);
	const robot = await page.screen.findByRole("button", { name: "Robot" });
	const asked: string[] = [];
	const request = document.documentElement.requestFullscreen.bind(document.documentElement);
	document.documentElement.requestFullscreen = (options) => {
		asked.push("asked");
		return request(options);
	};
	await page.user.click(page.screen.getByRole("button", { name: "Out" }));
	assert.deepEqual(asked, [], "the way out doesn't start it");
	await page.user.click(robot);
	await fullscreen(true);
	await document.exitFullscreen();
	await fullscreen(false);
	await page.user.click(robot);
	await fullscreen(true);
	page.render(null);
	await fullscreen(false);
	assert.equal(asked.length, 2);
});
