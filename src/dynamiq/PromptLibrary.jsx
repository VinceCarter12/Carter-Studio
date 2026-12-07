// DynamIQ prompt library: ready prompts the Studio agent (Claude) builds in the
// 3D space and on the timeline. Shipped prompts come from prompt-library.json;
// "My prompts" are saved to dynamiq-notes/my-prompts.json through the agent
// server, so Claude Code can read them and add its own.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FiEdit2, FiFlag, FiPlus, FiRefreshCw, FiSend, FiTrash2 } from "react-icons/fi";
import { useStudioShell } from "../shell/studio-shell-context.js";
import { addNote, sendToAgent } from "./notes-store.js";
import "./dynamiq.css";

const MINE = "mine";

async function loadPrompts() {
	const response = await fetch("/agent/dynamiq-prompts", { cache: "no-store" });
	if (!response.ok) throw new Error(`prompts ${response.status}`);
	return response.json();
}

async function saveMine(prompts) {
	const response = await fetch("/agent/dynamiq-prompts", {
		method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompts }),
	});
	if (!response.ok) throw new Error(`save ${response.status}`);
}

const clock = (frame, fps) => `${(frame / (fps || 24)).toFixed(1)} s`;

/** The text sent to Claude: the prompt plus where it lands in this project. */
function buildMessage(prompt, { projectName, sceneName, fps, frameCount }) {
	const lines = [
		`[DynamIQ prompt library: ${prompt.title}]`,
		`Project "${projectName || "Untitled Project"}", scene "${sceneName || "current"}", ${fps || 24} fps, timeline ${frameCount || "?"} frames.`,
	];
	if (prompt.frames) lines.push(`Place it on the timeline from frame ${prompt.frames[0]} to ${prompt.frames[1]}; lengthen the timeline if it is shorter.`);
	lines.push("Build it in the 3D scene now (set, characters, motion, camera and shots), then tell me in two lines what you made.", "", prompt.text);
	return lines.join("\n");
}

function Editor({ initial, onSave, onCancel }) {
	const [title, setTitle] = useState(initial?.title ?? "");
	const [text, setText] = useState(initial?.text ?? "");
	const [from, setFrom] = useState(initial?.frames?.[0] ?? "");
	const [to, setTo] = useState(initial?.frames?.[1] ?? "");
	const frames = from !== "" && to !== "" ? [Number(from), Number(to)] : undefined;
	return (
		<div className="dq-prompt-editor" onKeyDown={(e) => e.stopPropagation()}>
			<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title, e.g. Scene 7 · owner signs the deal" aria-label="Prompt title" />
			<textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="What Claude should build: set, cast, action, camera, frames" aria-label="Prompt text" />
			<div className="dq-prompt-row">
				<label>From frame <input type="number" min="0" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
				<label>to <input type="number" min="0" value={to} onChange={(e) => setTo(e.target.value)} /></label>
				<span style={{ flex: 1 }} />
				<button type="button" className="dq-btn" onClick={onCancel}>Cancel</button>
				<button type="button" className="dq-btn primary" disabled={!text.trim()} onClick={() => onSave({ ...initial, title: title.trim() || "Untitled prompt", text: text.trim(), frames, from: "designer", updatedAt: new Date().toISOString() })}>Save</button>
			</div>
		</div>
	);
}

export default function PromptLibrary({ onShowTimeline }) {
	const shell = useStudioShell();
	const scene = shell?.scenes?.find?.((entry) => entry.id === shell?.activeSceneId);
	const context = { projectName: shell?.projectName, sceneName: scene?.name, fps: shell?.tlFps || 24, frameCount: shell?.tlFrameCount };
	const [library, setLibrary] = useState({ groups: [], prompts: [] });
	const [mine, setMine] = useState([]);
	const [group, setGroup] = useState("all");
	const [query, setQuery] = useState("");
	const [editing, setEditing] = useState(null); // null | "new" | prompt id
	const [status, setStatus] = useState("");

	const reload = useCallback(() => {
		loadPrompts().then((data) => { setLibrary(data.library ?? { groups: [], prompts: [] }); setMine(data.mine ?? []); setStatus(""); })
			.catch(() => setStatus("Could not load prompts (is the agent server running?)"));
	}, []);
	useEffect(() => { reload(); }, [reload]);

	const persist = (next) => {
		setMine(next);
		saveMine(next).then(() => setStatus("Saved to dynamiq-notes/my-prompts.json")).catch(() => setStatus("Save failed"));
	};

	const groups = useMemo(() => [{ id: "all", name: "All" }, ...(library.groups ?? []), { id: MINE, name: `My prompts (${mine.length})` }], [library.groups, mine.length]);
	const all = useMemo(() => [...(library.prompts ?? []), ...mine.map((prompt) => ({ ...prompt, group: MINE }))], [library.prompts, mine]);
	const needle = query.trim().toLowerCase();
	const shown = all.filter((prompt) => (group === "all" || prompt.group === group)
		&& (!needle || `${prompt.title} ${prompt.text}`.toLowerCase().includes(needle)));

	const place = (prompt) => {
		const at = prompt.frames?.[0] ?? shell?.tlFrame ?? 0;
		shell?.setTlFrame?.(at);
		onShowTimeline?.();
		// Let the timeline show first so the note card opens beside its marker.
		requestAnimationFrame(() => addNote(at, `Prompt: ${prompt.title}\n${prompt.text}`));
	};

	return (
		<div className="dq-prompts" data-testid="dynamiq-prompts" onKeyDown={(e) => { if (e.target.matches?.("input, textarea")) e.stopPropagation(); }}>
			<div className="dq-prompts-bar">
				<div className="dq-prompts-groups" role="tablist" aria-label="Prompt groups">
					{groups.map((entry) => (
						<button key={entry.id} type="button" role="tab" aria-selected={group === entry.id} className={"dq-btn" + (group === entry.id ? " on" : "")} onClick={() => setGroup(entry.id)}>{entry.name}</button>
					))}
				</div>
				<input className="dq-prompts-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search prompts" aria-label="Search prompts" />
				<button type="button" className="dq-btn" onClick={() => { setGroup(MINE); setEditing("new"); }}><FiPlus size={12} /> New prompt</button>
				<button type="button" className="dq-icon" title="Reload from disk" onClick={reload}><FiRefreshCw size={13} /></button>
			</div>
			{status && <div className="dq-prompts-status">{status}</div>}
			{editing === "new" && <Editor onCancel={() => setEditing(null)} onSave={(prompt) => { persist([...mine, { ...prompt, id: `my-${Date.now().toString(36)}` }]); setEditing(null); }} />}
			<div className="dq-prompts-list">
				{shown.length === 0 && <div className="dq-prompts-empty">No prompts here yet. Use New prompt, or ask Claude to add some to my-prompts.json.</div>}
				{shown.map((prompt) => (editing === prompt.id ? (
					<Editor key={prompt.id} initial={prompt} onCancel={() => setEditing(null)} onSave={(next) => { persist(mine.map((p) => (p.id === prompt.id ? { ...next, id: p.id } : p))); setEditing(null); }} />
				) : (
					<article key={prompt.id} className={"dq-prompt" + (prompt.from === "claude" ? " claude" : "")}>
						<header>
							<strong>{prompt.title}</strong>
							{prompt.frames && <span className="dq-prompt-frames">f {prompt.frames[0]} to {prompt.frames[1]} · {clock(prompt.frames[0], context.fps)} to {clock(prompt.frames[1], context.fps)}</span>}
							{prompt.from === "claude" && <span className="dq-prompt-frames">from Claude</span>}
						</header>
						<p title={prompt.text}>{prompt.text}</p>
						<div className="dq-note-card-actions">
							<button type="button" className="dq-btn primary" title="Claude builds it in the 3D scene and on the timeline now" onClick={() => sendToAgent(buildMessage(prompt, context), true)}><FiSend size={12} /> Build it</button>
							<button type="button" className="dq-btn" title="Put it in the chat box to edit first" onClick={() => sendToAgent(buildMessage(prompt, context), false)}>Put in chat</button>
							<button type="button" className="dq-btn" title="Pin it as a note on the timeline" onClick={() => place(prompt)}><FiFlag size={12} /> Add as note</button>
							{prompt.group === MINE && <>
								<button type="button" className="dq-btn" title="Edit" onClick={() => setEditing(prompt.id)}><FiEdit2 size={12} /></button>
								<button type="button" className="dq-btn danger" title="Delete" onClick={() => persist(mine.filter((p) => p.id !== prompt.id))}><FiTrash2 size={12} /></button>
							</>}
						</div>
					</article>
				)))}
			</div>
		</div>
	);
}
