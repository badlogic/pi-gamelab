// A game's frame on page stand-ins (`game-frame.tsx`): a refused address shows its words in the frame's place, never a
// blank player; and the robot stays held while its address is out, past the frame's end. The robot here is a snapshot
// of a held stand-in object (`SpeechAttempts`, the lab's own) with the frame's two methods: the frame's action names it
// (`Player` is `Owned`). Run with `node --conditions=source --import @earendil-works/pi-roam/v1/testing/page --test
// test/game-frame.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useMemo } from "react";
import { type GameId, SpeechAttempts } from "../contract.ts";
import { GameFrame } from "../game-frame.tsx";
import { PLACES_TREE, pastLinger, released } from "./past-linger.tsx";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

/** A page serving the lab's staging object, whose snapshot the frame's robot is. */
function opened(): Promise<PageStandIns> {
	return pageStandIns(
		{
			builtIns: ["things"],
			tree: PLACES_TREE,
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
}

/** The frame over a robot whose address `gameUrl` answers: a snapshot of the held object with the frame's methods. */
function Framed({ gameUrl }: { readonly gameUrl: () => Promise<{ url: string }> }) {
	const hold = useHeld(SpeechAttempts, {}, []);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	const player = useMemo(() => plain && { ...plain, gameUrl, reportErrors: async () => null }, [plain, gameUrl]);
	return player === undefined ? null : <GameFrame game={"g" as GameId} player={player} revision={1} title="Game" />;
}

describe("a game's frame", () => {
	// Astra, milestone 4: a refused address left the player blank, its words only in the console.
	it("shows a refused address's words in its place", async () => {
		page = await opened();
		const refused = async () => {
			throw new Error("game refused");
		};
		page.render(<Framed gameUrl={refused} />);
		await waitFor(() =>
			assert.match(
				document.querySelector("[data-error-line]")?.textContent ?? "",
				/game refused/,
				"a refused game's words in the frame",
			),
		);
		assert.ok(document.querySelector("iframe") === null);
		assert.deepEqual(page.errors, []);
	});

	// Astra and b1793, milestone 5: the frame's action named no object, so the robot could be let go with its address
	// still out.
	it("keeps the robot held while its address is out, past the frame's end", async () => {
		page = await opened();
		const address = Promise.withResolvers<{ url: string }>();
		let asked = 0;
		const gameUrl = () => {
			asked++;
			return address.promise;
		};
		page.render(<Framed gameUrl={gameUrl} />);
		// Asked at the mount and again at StrictMode's replayed mount (the page stand-ins render in StrictMode): the first
		// ask dropped by the frame, still out.
		await waitFor(() => assert.equal(asked, 2, "the address asked, again by StrictMode's replayed mount"));
		// The frame gone, then more places let go than may linger: a robot nothing kept would be released now.
		await pastLinger(page);
		assert.equal(released(page, SpeechAttempts.name), false, "the robot held while its address is out");
		address.resolve({ url: "about:blank" });
		assert.deepEqual(page.errors, []);
	});
});
