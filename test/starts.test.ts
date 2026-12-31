// Labs over the starts of a Pi. One made when each had a speech server's address and token (`retired.ts`): the next start
// deletes the token from Secrets and the row, and the lab gets a Speech service of the Voice mode plugin's, once
// (`speech.ts`); the old store is opened with the rows that version wrote. One on a Pi without that plugin: made, its
// robot without a voice, and given one at the start that has the plugin.
import assert from "node:assert/strict";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type KindName, type ThingId, ThingsList, type WorkspaceId, Workspace } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { owner, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Lab, RobotKind } from "../contract.ts";
import { LabStore } from "../store.ts";
import { fakeVoice } from "./fake-voice.ts";
import { LAB, LAB_WITHOUT_VOICE, VOICE } from "./plugin-copy.ts";

/** Polls `read` until `done` holds (10 s at most). */
async function eventually<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
	const deadline = Date.now() + 10_000;
	for (;;) {
		const value = await read();
		if (done(value)) return value;
		if (Date.now() > deadline) throw new Error("eventually: never");
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

const rowsOf = (t: TestServer) =>
	t.host.root(async (ctx) => (await (await ctx.get(LabStore, {})).speeches.all.page({}, 10, ctx)).items, context);

const SPEECH = "badlogic.voice.speech" as KindName;

/** The Speech services living in `workspace` itself. */
const own = (t: TestServer, workspace: WorkspaceId) =>
	t.host.root(async (ctx) => {
		const watch = await (await ctx.get(ThingsList, { workspace, kind: SPEECH, from: "" })).list.watch(ctx);
		await watch.stop();
		return watch.value.rows.filter((row) => row.from === null).map((row) => row.thing);
	}, context);

/** How often `workspace` was asked a Speech service for. */
const given = (workspace: WorkspaceId) => fakeVoice.given.filter((one) => one.workspace === workspace).length;

it("drops an old lab's address, token and voice at the next start and gives it a Speech service, nobody doing anything", async () => {
	let t = await testServer({ plugins: [LAB_WITHOUT_VOICE] }, context);
	try {
		await eventually(
			() => t.host.root(async (ctx) => (await ctx.get(OneThing, { kind: "pi.secrets.file" as KindName })).thing.value, context),
			(vault) => vault !== "",
		);
		const me = await owner(t, context);
		const { lab, robot, token } = await t.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const made = await makeWorkspace(
				things,
				Lab,
				{ workspace: pi, name: "Old lab", input: { child: "Leo" }, by: { kind: "person", person: me.person } },
				ctx,
			);
			const store = await ctx.get(LabStore, {});
			const row = (await store.robots.inWorkspace.page({ workspace: made.workspace }, 1, ctx)).items[0]!;
			// The token is kept under a live thing: the robot stands for the old speech service.
			const handle = await (await ctx.get(Secrets, {})).put(
				{ thing: row.robot as ThingId, value: new TextEncoder().encode("old-token") },
				ctx,
			);
			return { lab: made.workspace, robot: row.robot, token: handle };
		}, context);
		const dataDir = t.dataDir;
		await t.stop(context);
		const store = new DatabaseSync(join(dataDir, "server", "store.sqlite"));
		const table = '"demo.gamelab.store:demo.gamelab.speeches"';
		const columns = (store.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(({ name }) => name);
		assert.deepEqual(columns.slice(0, 4), ["speech", "workspace", "url", "token"]);
		store
			.prepare(`INSERT INTO ${table} VALUES (${columns.map(() => "?").join(", ")})`)
			.run(robot, lab, "https://voice.example.com", token, ...columns.slice(4).map(() => 1));
		// The robot's settings as that version wrote them: with a voice of its own.
		const robots = '"demo.gamelab.store:demo.gamelab.robots"';
		const { settings } = store.prepare(`SELECT settings FROM ${robots} WHERE robot = ?`).get(robot) as { settings: string };
		const old = { ...JSON.parse(settings), voice: { engine: "kokoro", voice: "af_heart", speed: 0.9 } };
		store.prepare(`UPDATE ${robots} SET settings = ? WHERE robot = ?`).run(JSON.stringify(old), robot);
		store.close();
		t = await testServer({ plugins: [LAB, VOICE], dataDir }, context);
		await eventually(() => rowsOf(t), (rows) => rows.length === 0);
		await assert.rejects(
			t.host.root(
				async (ctx) => (await ctx.get(Secrets, {})).get({ thing: robot as ThingId, token: token as never }, ctx),
				context,
			),
		);
		await eventually(() => own(t, lab), (rows) => rows.length === 1);
		assert.deepEqual(fakeVoice.given.filter((one) => one.workspace === lab), [{ workspace: lab, language: "de", by: "plugin" }]);
		const kept = await t.host.root(
			async (ctx) => (await (await ctx.get(LabStore, {})).robots.one.page({ robot }, 1, ctx)).items[0]!.settings,
			context,
		);
		assert.deepEqual([kept.child, "voice" in kept], ["Leo", false]);
		// A parent deletes it: the next start doesn't bring it back.
		const [mine] = await own(t, lab);
		await (await t.client(await owner(t, context), context)).root(async (ctx) => {
			await (await ctx.get(Workspace, { workspace: lab })).removeThing!({ thing: mine! }, ctx);
		}, context);
		await t.stop(context);
		t = await testServer({ plugins: [LAB, VOICE], dataDir }, context);
		// A lab made now is given its own after the look over the others.
		const next = await makeLab(t, "Next lab");
		await eventually(() => own(t, next), (rows) => rows.length === 1);
		assert.deepEqual([given(lab), await own(t, lab)], [1, []]);
	} finally {
		await t.close(context);
	}
});

/** A lab named `name` in Pi, made by the machine's owner. */
async function makeLab(t: TestServer, name: string): Promise<WorkspaceId> {
	const me = await owner(t, context);
	return t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const workspace = await things.pi({}, ctx);
		const made = { workspace, name, input: { child: "Leo", language: "en" }, by: { kind: "person", person: me.person } } as const;
		return (await makeWorkspace(things, Lab, made, ctx)).workspace;
	}, context);
}

it("works without the Voice mode plugin, its robot without a voice, and gets one once the plugin is there", async () => {
	let t = await testServer({ plugins: [LAB_WITHOUT_VOICE] }, context);
	try {
		const lab = await makeLab(t, "Quiet lab");
		const robotOf = async () =>
			(await t.host.root(
				async (ctx) => (await (await ctx.get(LabStore, {})).robots.inWorkspace.page({ workspace: lab }, 1, ctx)).items[0],
				context,
			))!;
		await eventually(robotOf, (row) => row.session !== "");
		const { robot } = await robotOf();
		const state = async () =>
			(await t.client(await owner(t, context), context)).root(
				async (ctx) => (await (await ctx.get(RobotKind.contract, { workspace: lab, thing: robot })).voiceState!({}, ctx)).state,
				context,
			);
		assert.equal(await state(), "missing");
		assert.equal(given(lab), 0);
		const dataDir = t.dataDir;
		await t.stop(context);
		t = await testServer({ plugins: [LAB, VOICE], dataDir }, context);
		await eventually(() => own(t, lab), (rows) => rows.length === 1);
		assert.equal(await state(), "ready");
		assert.deepEqual(fakeVoice.given.filter((one) => one.workspace === lab), [{ workspace: lab, language: "en", by: "plugin" }]);
	} finally {
		await t.close(context);
	}
});
