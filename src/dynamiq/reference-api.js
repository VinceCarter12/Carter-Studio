// DynamIQ Reference page: talks to /agent/dynamiq-ref (bin/agent/dynamiq-reference-route.mjs)
// and holds the page's open/closed state so the mode bar button and the page share it.
import { useSyncExternalStore } from "react";

const BASE = "/agent/dynamiq-ref";

async function call(path, options) {
	const response = await fetch(`${BASE}${path}`, { cache: "no-store", ...options });
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(body.error || `${path} ${response.status}`);
	return body;
}

export const listVideos = () => call("/list");
export const loadVideo = (id) => call(`/video/${encodeURIComponent(id)}`);
export const saveNotes = (id, notes, board) => call(`/video/${encodeURIComponent(id)}/notes`, {
	method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ notes, board }),
});
export const saveMeta = (id, meta) => call(`/video/${encodeURIComponent(id)}/meta`, {
	method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(meta),
});
export const fileUrl = (id, rel) => `${BASE}/file/${encodeURIComponent(id)}/${rel}`;
export const sourceUrl = (id) => fileUrl(id, "source");

/** Uploads one video with progress (XHR, so the bar moves). */
export function uploadVideo(file, { project = "", tags = [] } = {}, onProgress) {
	return new Promise((resolve, reject) => {
		const params = new URLSearchParams({ name: file.name, project, tags: tags.join(",") });
		const xhr = new XMLHttpRequest();
		xhr.open("POST", `${BASE}/upload?${params}`);
		xhr.setRequestHeader("content-type", "application/octet-stream");
		xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
		xhr.onload = () => {
			let body = {};
			try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
			if (xhr.status >= 200 && xhr.status < 300) resolve(body.video); else reject(new Error(body.error || `upload ${xhr.status}`));
		};
		xhr.onerror = () => reject(new Error("upload failed (is the dev server running?)"));
		xhr.send(file);
	});
}

export async function frameDataUrl(url) {
	const blob = await (await fetch(url)).blob();
	return new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(blob); });
}

export const KINDS = [
	{ id: "action", label: "Action", hint: "What happens" },
	{ id: "camera", label: "Camera", hint: "Lens, angle, move" },
	{ id: "light", label: "Light", hint: "Light, grade, mood" },
	{ id: "transition", label: "Transition", hint: "Cut, whip, in shot change" },
	{ id: "topic", label: "Topic", hint: "What this part is about" },
	{ id: "take", label: "Take for ours", hint: "What we use in our reel" },
	{ id: "note", label: "Note", hint: "Anything else" },
];

export const clock = (t) => (t == null ? "board" : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`);

// Open state, shared by the mode bar button and the page.
let state = { open: false, videoId: null };
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
export function setReference(next) { state = { ...state, ...next }; emit(); }
if (typeof window !== "undefined") window.addEventListener("dynamiq:reference-open", () => setReference({ open: true }));
export function useReferenceState() {
	return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => state);
}
