// A held object with one method, for page tests that need any held object of the plugin's to stand for the robot.
import { method, obj, Server, str } from "@earendil-works/pi-roam/v1";
import { gamelabPlugin } from "../plugin.ts";

export const HeldStandIn = gamelabPlugin.remote("test-held", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { stage: method(obj({ token: str() }), obj({ attempt: str() })) },
});
