// DynamIQ timeline notes: one list per project scene, saved to disk through
// /agent/dynamiq-notes (dynamiq-notes/<project>.json) so Claude Code can read
// and answer them. Its own undo and redo; changes made on disk show up here.
import { useSyncExternalStore } from "react";

const URL_PATH = "/agent/dynamiq-notes";
const SAVE_DELAY_MS = 400;
const POLL_MS = 4000;
const HISTORY_MAX = 100;

let state = { key: "", project: "", sceneId: "", sceneName: "", fps: 24, frameCount: null, notes: [], status: "idle", undo: [], redo: [], openId: null };
const listeners = new Set();
let saveTimer = null;
let pollTimer = null;
let lastDiskStamp = "";

const emit = () => { for (const listener of listeners) listener(); };
const set = (patch) => { state = { ...state, ...patch }; emit(); };
const newId = () => `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const stampOf = (doc, sceneId) => JSON.stringify(doc?.scenes?.[sceneId]?.notes ?? []);

async function fetchDoc(project) {
	const res = await fetch(`${URL_PATH}?project=${encodeURIComponent(project)}`, { cache: "no-store" });
	if (!res.ok) throw new Error(`notes ${res.status}`);
	return res.json();
}

async function save() {
	saveTimer = null;
	const { project, sceneId, sceneName, fps, frameCount, notes } = state;
	if (!project || !sceneId) return;
	try {
		set({ status: "saving" });
		const res = await fetch(URL_PATH, { method: "POST", headers: { "content-type": "application/json" },
			body: JSON.stringify({ project, sceneId, sceneName, fps, frameCount, notes }) });
		lastDiskStamp = JSON.stringify(notes);
		set({ status: res.ok ? "saved" : "error" });
	} catch {
		set({ status: "error" });
	}
}

const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, SAVE_DELAY_MS); };

async function poll() {
	if (!state.project || saveTimer) return;
	try {
		const doc = await fetchDoc(state.project);
		const stamp = stampOf(doc, state.sceneId);
		if (stamp !== lastDiskStamp && !saveTimer) {
			lastDiskStamp = stamp;
			set({ notes: doc.scenes?.[state.sceneId]?.notes ?? [] });
		}
	} catch { /* server away: keep what we have */ }
}

/** Point the store at a project scene; loads its notes from disk. */
export async function bindNotes({ project, sceneId, sceneName, fps, frameCount }) {
	const key = `${project}|${sceneId}`;
	if (key === state.key) {
		if (sceneName !== state.sceneName || fps !== state.fps || frameCount !== state.frameCount) set({ sceneName, fps, frameCount });
		return;
	}
	if (saveTimer) { clearTimeout(saveTimer); await save(); }
	set({ key, project, sceneId, sceneName, fps, frameCount, notes: [], undo: [], redo: [], openId: null, status: "loading" });
	try {
		const doc = await fetchDoc(project);
		if (state.key !== key) return;
		lastDiskStamp = stampOf(doc, sceneId);
		const own = doc.scenes?.[sceneId];
		// An unsaved project can come back with a new scene id: adopt the notes
		// saved under the same scene name (the newest that has any) and re-save them here.
		const adopted = own ? null : Object.values(doc.scenes ?? {})
			.filter((scene) => scene?.name === sceneName && scene.notes?.length)
			.sort((a, b) => String(b.notes.at(-1)?.updatedAt).localeCompare(String(a.notes.at(-1)?.updatedAt)))[0];
		set({ notes: own?.notes ?? adopted?.notes ?? [], status: "saved" });
		if (adopted) scheduleSave();
	} catch {
		set({ status: "offline" });
	}
	clearInterval(pollTimer);
	pollTimer = setInterval(poll, POLL_MS);
}

function commit(notes, extra = {}) {
	set({ notes, undo: [...state.undo, state.notes].slice(-HISTORY_MAX), redo: [], ...extra });
	scheduleSave();
}

export function addNote(frame, text = "") {
	const note = { id: newId(), frame: Math.max(0, Math.round(frame)), text, done: false, from: "designer", updatedAt: new Date().toISOString() };
	commit([...state.notes, note].sort((a, b) => a.frame - b.frame), { openId: note.id });
	return note;
}

export function updateNote(id, patch) {
	const notes = state.notes.map((note) => (note.id === id ? { ...note, ...patch, updatedAt: new Date().toISOString() } : note));
	commit(notes.sort((a, b) => a.frame - b.frame));
}

export function removeNote(id) {
	commit(state.notes.filter((note) => note.id !== id), state.openId === id ? { openId: null } : {});
}

export function clearNotes() { if (state.notes.length) commit([], { openId: null }); }

export function undoNotes() {
	if (!state.undo.length) return;
	set({ notes: state.undo.at(-1), undo: state.undo.slice(0, -1), redo: [...state.redo, state.notes] });
	scheduleSave();
}

export function redoNotes() {
	if (!state.redo.length) return;
	set({ notes: state.redo.at(-1), redo: state.redo.slice(0, -1), undo: [...state.undo, state.notes] });
	scheduleSave();
}

export const openNote = (id) => set({ openId: id });
export const closeNote = () => set({ openId: null });
export const notesSnapshot = () => state;

export function useDynamiqNotes() {
	return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => state, () => state);
}

const clock = (frame, fps) => {
	const s = frame / (fps || 24);
	return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
};

/** The message the Studio agent gets for one note or for all of them. */
export function noteBrief(notes, { sceneName, fps, shots = [] } = {}) {
	const shotAt = (frame) => shots.find((shot) => frame >= shot.startFrame && frame <= shot.endFrame);
	const rows = notes.map((note) => {
		const shot = shotAt(note.frame);
		return `- Frame ${note.frame} (${clock(note.frame, fps)})${shot ? `, shot "${shot.name || shot.id}"` : ""}: ${note.text.trim() || "(no text)"}`;
	});
	return [
		`Timeline notes from the designer for ${sceneName || "this scene"} (${fps || 24} fps). Change the scene at each marked frame as the note says, keep everything else as it is, then tell me what you changed per note:`,
		...rows,
	].join("\n");
}

/** Put text in the Studio agent composer; send it too when send is true. */
export function sendToAgent(text, send = false) {
	window.dispatchEvent(new CustomEvent("cozyclay:agent-panel-open"));
	window.dispatchEvent(new CustomEvent("cozyclay:agent-draft", { detail: { text, send } }));
}
