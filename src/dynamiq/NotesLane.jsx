// DynamIQ Notes lane: click the lane to mark a frame and type what to change
// there. Each marker opens a note card: send it to Claude (the Studio agent),
// put it in the chat box, tick it done or delete it. Notes save to disk
// (dynamiq-notes/<project>.json) so Claude Code reads them too.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiCornerUpLeft, FiCornerUpRight, FiSend, FiTrash2, FiX, FiCheck } from "react-icons/fi";
import { useStudioShell } from "../shell/studio-shell-context.js";
import { bindNotes, closeNote, noteBrief, openNote, redoNotes, removeNote, sendToAgent, undoNotes, updateNote, useDynamiqNotes } from "./notes-store.js";
import "./dynamiq.css";

const pct = (frame, count) => `${(count > 1 ? frame / (count - 1) : 0) * 100}%`;

function useNotesBinding() {
	const shell = useStudioShell();
	const project = shell?.projectName || "Untitled Project";
	const sceneId = shell?.activeSceneId || "scene";
	const scene = (shell?.scenes ?? shell?.sceneList ?? []).find?.((entry) => entry.id === sceneId);
	const sceneName = scene?.name || sceneId;
	const fps = shell?.tlFps || 24;
	const frameCount = shell?.tlFrameCount || null;
	useEffect(() => { bindNotes({ project, sceneId, sceneName, fps, frameCount }); }, [project, sceneId, sceneName, fps, frameCount]);
	return { shell, sceneName, fps };
}

function NoteCard({ note, anchor, onClose, context }) {
	const [text, setText] = useState(note.text);
	const areaRef = useRef(null);
	// Deliberate: a note edited on disk (by Claude) or by undo replaces the draft.
	// eslint-disable-next-line react-hooks/set-state-in-effect
	useEffect(() => { setText(note.text); }, [note.id, note.text]);
	useEffect(() => { areaRef.current?.focus(); }, [note.id]);
	const commitText = () => { if (text !== note.text) updateNote(note.id, { text }); };
	// Save while typing too (after a short pause), so a closed tab never loses a note.
	useEffect(() => {
		if (text === note.text) return undefined;
		const timer = setTimeout(() => updateNote(note.id, { text }), 900);
		return () => clearTimeout(timer);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [text]);
	const brief = () => noteBrief([{ ...note, text }], context);
	const left = Math.min(Math.max(8, anchor.left - 150), window.innerWidth - 316);
	const top = Math.max(8, anchor.top - 216);
	return createPortal(
		<div className="dq-note-card" style={{ left, top }} role="dialog" aria-label="Timeline note"
			onKeyDown={(e) => { if (e.key === "Escape") { commitText(); onClose(); } e.stopPropagation(); }}>
			<div className="dq-note-card-head">
				<strong>Frame {note.frame}</strong>
				<span>{(note.frame / (context.fps || 24)).toFixed(2)} s{note.from === "claude" ? " · from Claude" : ""}</span>
				<button type="button" className="dq-icon" title="Close (Esc)" onClick={() => { commitText(); onClose(); }}><FiX size={13} /></button>
			</div>
			<textarea ref={areaRef} value={text} placeholder="What should change at this frame? e.g. camera lower, she stops here, lights switch on"
				onChange={(e) => setText(e.target.value)} onBlur={commitText}
				onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitText(); sendToAgent(brief(), true); } }} />
			<div className="dq-note-card-actions">
				<button type="button" className="dq-btn primary" title="Send this note to Claude now (Ctrl+Enter)" onClick={() => { commitText(); sendToAgent(brief(), true); }}><FiSend size={12} /> Send to Claude</button>
				<button type="button" className="dq-btn" title="Put it in the chat box to edit first" onClick={() => { commitText(); sendToAgent(brief(), false); }}>Put in chat</button>
				<button type="button" className={"dq-btn" + (note.done ? " on" : "")} title="Mark done" onClick={() => { commitText(); updateNote(note.id, { done: !note.done }); }}><FiCheck size={12} /></button>
				<button type="button" className="dq-btn danger" title="Delete note" onClick={() => removeNote(note.id)}><FiTrash2 size={12} /></button>
			</div>
		</div>,
		document.body,
	);
}

/** The markers inside the Notes lane. */
export function NotesLane({ displayFrameCount }) {
	const { shell, sceneName, fps } = useNotesBinding();
	const { notes, openId } = useDynamiqNotes();
	const [anchor, setAnchor] = useState(null);
	const laneRef = useRef(null);
	const open = notes.find((note) => note.id === openId);
	// Deliberate: the card is placed from the marker's measured DOM position.
	/* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
	useEffect(() => {
		if (!open) { setAnchor(null); return; }
		const el = laneRef.current?.querySelector(`[data-dq-note="${open.id}"]`);
		const rect = el?.getBoundingClientRect();
		if (rect) setAnchor({ left: rect.left + rect.width / 2, top: rect.top });
	}, [open?.id, open?.frame, notes.length]);
	/* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
	const context = { sceneName, fps, shots: shell?.shots ?? [] };
	return (
		<span ref={laneRef} className="dq-notes">
			{notes.map((note) => (
				<button type="button" key={note.id} data-dq-note={note.id}
					className={"dq-note-marker" + (note.done ? " done" : "") + (note.id === openId ? " open" : "") + (note.from === "claude" ? " claude" : "")}
					style={{ left: pct(note.frame, displayFrameCount) }}
					title={`Frame ${note.frame}: ${note.text || "(empty note)"}`}
					onPointerDown={(e) => e.stopPropagation()}
					onClick={(e) => { e.stopPropagation(); shell?.setTlFrame?.(note.frame); openNote(note.id); }}
					onContextMenu={(e) => { e.preventDefault(); removeNote(note.id); }}>
					<span className="dq-note-flag">{note.text ? note.text.slice(0, 18) : "…"}</span>
				</button>
			))}
			{open && anchor && <NoteCard note={open} anchor={anchor} onClose={closeNote} context={context} />}
		</span>
	);
}

/** The Notes lane header: name, count, send all, undo, redo. */
export function NotesLaneLabel() {
	const shell = useStudioShell();
	const { notes, undo, redo, status } = useDynamiqNotes();
	const open = notes.filter((note) => !note.done);
	const scene = (shell?.scenes ?? []).find?.((entry) => entry.id === shell?.activeSceneId);
	return (
		<span className="tl-track-subrow dq-notes-label">
			<span className="tl-track-chip dq-chip" data-lane-label="Notes" title={`Click the lane to mark a frame. Saved to dynamiq-notes (${status}).`}>Notes{notes.length ? ` ${open.length}/${notes.length}` : ""}</span>
			<button type="button" className="dq-icon" title="Send all open notes to Claude" disabled={!open.length}
				onClick={() => sendToAgent(noteBrief(open, { sceneName: scene?.name, fps: shell?.tlFps, shots: shell?.shots ?? [] }), true)}><FiSend size={11} /></button>
			<button type="button" className="dq-icon" title="Undo note change" disabled={!undo.length} onClick={undoNotes}><FiCornerUpLeft size={11} /></button>
			<button type="button" className="dq-icon" title="Redo note change" disabled={!redo.length} onClick={redoNotes}><FiCornerUpRight size={11} /></button>
		</span>
	);
}
