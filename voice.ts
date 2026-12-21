// The lab's voice room on the server: `WS <ROOM_PATH>/<workspace>/<robot>` (reached through a single-use address,
// `voiceUrl`) bridged to the speech service's `/room` (sts-server, p2's speech service: its protocol is p2's voice
// plugin's, `voice/protocol.ts` here). The page talks only to pi; pi signs in to the service with the speech service's
// token (from Secrets, never sent to a page) and tells it who is talking, from the request's person: the robot's
// voice is the lab's own room (`p2-gamelab-<robot>`), its speaker the person holding Play on the robot. The socket
// closes when the person loses Play, when the service goes, or when the page goes.

import { type Ctx, checkValue, contribute, type PiRoamPrincipal, type PersonId, WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { abortWhenLost, Http, type HttpRequest, People } from "@earendil-works/pi-roam/v1/server";
import { RobotId, RobotKind, ROOM_PATH } from "./contract.ts";
import { gamelabPlugin } from "./plugin.ts";
import { speechAt, withToken } from "./speech.ts";

/** A browser's text commands the room takes (anything else is dropped): p2's voice protocol. */
const COMMANDS = new Set(["reset", "vad", "config", "speak", "cancel"]);

/** The largest frame the page sends: 16 kHz PCM16 microphone frames are a few KB; a speak command at most a few. */
const MAX_PAYLOAD = 64 * 1024;

/** Serves the voice room's socket on `host`. */
export function serveVoice(host: Parameters<typeof contribute>[0]): void {
	contribute(host, gamelabPlugin.id("voice"), (self) => {
		self.contribute(Http, {
			sockets: { [`${ROOM_PATH}/:workspace/:robot`]: { handler: (socket, request, ctx) => bridge(socket, request, ctx) } },
			maxPayload: MAX_PAYLOAD,
		});
	});
}

/** The service's room name for a robot (its pattern: `^p2-[A-Za-z0-9_-]{3,160}$`). */
function roomOf(robot: string): string {
	return `p2-gamelab-${robot.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 140)}`;
}

/** Bridges the page's `socket` to the service's room, as the request's person, while they keep Play on the robot. */
async function bridge(socket: import("ws").WebSocket, request: HttpRequest, ctx: Ctx): Promise<void> {
	const { workspace, robot } = request.params;
	const principal = ctx.principal as PiRoamPrincipal | undefined;
	if (checkValue(WorkspaceId, workspace) !== undefined || checkValue(RobotId, robot) !== undefined || principal?.kind !== "person") {
		socket.close(1008, "Not a robot");
		return;
	}
	let ref: Awaited<ReturnType<typeof ctx.get<typeof RobotKind.contract>>>;
	try {
		ref = await ctx.get(RobotKind.contract, { workspace: workspace as WorkspaceId, thing: robot as RobotId });
	} catch {
		socket.close(1008, "Not available");
		return;
	}
	if (withTicks(ref, "play") === undefined) {
		socket.close(1008, "Not available");
		return;
	}
	const speech = await speechAt(workspace as WorkspaceId, ctx);
	if (speech === undefined) {
		// The page says the reason as it is (`voice/engine.ts`, `UNSET_CODE`).
		socket.close(1013, "The speech service has no token yet: set it in the lab's Robot tab");
		return;
	}
	const name = await personName(ctx, principal.person);
	const upstream = await withToken(speech, ctx, async (token) =>
		new WebSocket(`${speech.url.replace(/^http/, "ws")}/room`, {
			headers: {
				Authorization: `Bearer ${token}`,
				"X-Room": roomOf(robot!),
				"X-Participant-Id": principal.person.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "person",
				"X-Participant-Name": encodeURIComponent(name.slice(0, 64)),
				"X-Participant-Role": "owner",
			},
		} as unknown as string[]),
	);
	upstream.binaryType = "arraybuffer";
	// Commands sent before the service answers wait for it (microphone frames are dropped: a few ms).
	const early: string[] = [];
	let closed = false;
	const close = (code = 1000, reason = "") => {
		if (closed) return;
		closed = true;
		try {
			socket.close(code, reason);
		} catch {}
		try {
			upstream.close();
		} catch {}
	};
	upstream.addEventListener("open", () => {
		for (const command of early.splice(0)) upstream.send(command);
	});
	upstream.addEventListener("message", (event) => {
		if (socket.readyState !== socket.OPEN) return;
		if (typeof event.data === "string") socket.send(event.data);
		else socket.send(new Uint8Array(event.data as ArrayBuffer), { binary: true });
	});
	upstream.addEventListener("close", () => close(1011, "Speech service closed"));
	upstream.addEventListener("error", () => close(1011, "Speech service failed"));
	socket.on("message", (data, binary) => {
		if (binary) {
			if (upstream.readyState === WebSocket.OPEN) upstream.send(new Uint8Array(data as Buffer));
			return;
		}
		const text = data.toString();
		let type: unknown;
		try {
			type = (JSON.parse(text) as { type?: unknown }).type;
		} catch {
			return;
		}
		if (typeof type !== "string" || !COMMANDS.has(type)) return;
		if (upstream.readyState === WebSocket.OPEN) upstream.send(text);
		else if (upstream.readyState === WebSocket.CONNECTING) early.push(text);
	});
	socket.on("close", () => close());
	// Play withdrawn (a role taken back, the lab gone): the room ends at once.
	const lost = new AbortController();
	lost.signal.addEventListener("abort", () => close(1008, "Access ended"), { once: true });
	abortWhenLost(ref, "voiceUrl", lost, ctx);
}

/** The person's name, as the room shows it to others in it. */
async function personName(ctx: Ctx, person: PersonId): Promise<string> {
	try {
		const people = await ctx.get(People, {});
		const found = await people.persons.ofIds.page({ persons: [person] }, 1, ctx);
		return (found.items[0] as { name?: string } | undefined)?.name ?? "child";
	} catch {
		return "child";
	}
}
