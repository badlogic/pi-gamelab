// The child's screen on page stand-ins (`kid-view.tsx`): a game picked while the last pick is still out goes too (the
// picks overlap, as each tap did before), in the order picked; the robot shows the latest one asked (its `show`,
// `server.ts`). The robot here is a snapshot of a held stand-in object (`SpeechAttempts`, the lab's own) with `show`.
// Run with `node --conditions=source --import @earendil-works/p4/v1/testing/page --test test/kid-view.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/p4/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/p4/v1/testing/page";
import { useHeld } from "@earendil-works/p4/v1/web";
import { useMemo } from "react";
import { type GameId, SpeechAttempts } from "../contract.ts";
import { KidView } from "../kid-view.tsx";
import type { Play, RobotHeld } from "../robot-held.ts";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

/** The robot as the screen reads it: two games, none shown, no session yet. */
const HELD = {
	data: {
		settings: {},
		games: { rows: [{ game: "a", title: "A" }, { game: "b", title: "B" }], moreAfter: false },
		session: null,
		showing: null,
	},
} as unknown as RobotHeld;

/** The screen over a robot whose `show` is `show`: a snapshot of the held object with it. */
function Screen({ show }: { readonly show: Play["show"] }) {
	const hold = useHeld(SpeechAttempts, {}, []);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	// The screen calls only `show`; the rest of Play is never reached here.
	const play = useMemo(() => plain && ({ ...plain, show } as unknown as Play), [plain, show]);
	return play === undefined ? null : <KidView held={HELD} play={play} />;
}

describe("the child's screen", () => {
	// Astra and b1793, milestone 5: a second pick while the first was out was refused as busy and dropped.
	it("sends a game picked while the last pick is still out, in the order picked", async () => {
		page = await pageStandIns(
			{
				builtIns: ["things"],
				serve: [
					{
						serve: (host) =>
							host.serve(SpeechAttempts, () => ({ stage: async () => ({ attempt: "a" }) }), {
								admit: () => constant(allow({})),
							}),
					},
				],
			},
			context,
		);
		// jsdom draws no canvas: the screen's robot face asks for one.
		Object.assign(window.HTMLCanvasElement.prototype, { getContext: () => null });
		const first = Promise.withResolvers<null>();
		const asked: (GameId | null)[] = [];
		const show: Play["show"] = async ({ game }) => {
			asked.push(game);
			if (game === "a") await first.promise;
			return null;
		};
		page.render(<Screen show={show} />);
		await page.user.click(await page.screen.findByText("A"));
		await page.user.click(await page.screen.findByText("B"));
		const sent = [...asked];
		first.resolve(null);
		assert.deepEqual(sent, ["a", "b"], "the second pick went while the first was out");
	});
});
