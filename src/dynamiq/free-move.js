// DynamIQ "Free move": Topview-style navigation in the 3D view.
// On: left drag on empty space looks around, and W A S D / Q E move the camera
// while the pointer is over the 3D view (no button held). Right drag, middle
// drag, Alt drag and the wheel keep working as before. Off: the stock bindings,
// where W / E / R are the Move / Rotate / Scale tools.
import { useSyncExternalStore } from "react";

const KEY = "dynamiq.free-move.v1";
const listeners = new Set();

function read() {
	try { return globalThis.localStorage?.getItem(KEY) !== "off"; } catch { return true; }
}

let on = read();

export function freeMoveOn() { return on; }

export function setFreeMove(next) {
	on = Boolean(next);
	try { globalThis.localStorage?.setItem(KEY, on ? "on" : "off"); } catch { /* private mode: session only */ }
	for (const listener of listeners) listener();
}

export function useFreeMove() {
	return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => on, () => on);
}
