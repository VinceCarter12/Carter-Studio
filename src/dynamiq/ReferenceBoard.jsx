// DynamIQ Reference page, Board tab: every frame and every note on one free
// canvas. Drag anything anywhere, drag empty space to pan, wheel to zoom,
// double click empty space for a new note. Positions save with the notes.
import { useEffect, useMemo, useRef, useState } from "react";
import { FiMaximize, FiTrash2 } from "react-icons/fi";
import { KINDS, clock, fileUrl } from "./reference-api.js";

const COLS = 8, CELL_W = 230, CELL_H = 470, NOTE_W = 200;

function defaultLayout(frames, notes, aspect) {
	// Frames in rows of COLS; each frame's notes stack under it; a row is as
	// tall as its longest stack, so nothing overlaps at first.
	const items = {};
	const thumbH = Math.round(200 / aspect);
	const byFrame = frames.map(() => []);
	const loose = [];
	for (const n of notes) {
		const fi = n.t == null ? -1 : frames.findLastIndex((f) => f.t <= n.t + 0.001);
		(fi < 0 ? loose : byFrame[fi]).push(n);
	}
	const noteH = (n) => 64 + Math.ceil((n.text.length || 10) / 30) * 16;
	let y = 0;
	for (let row = 0; row * COLS < frames.length; row += 1) {
		let tallest = 0;
		for (let c = 0; c < COLS; c += 1) {
			const i = row * COLS + c; if (i >= frames.length) break;
			items[`f:${frames[i].key}`] = { x: c * CELL_W, y };
			let ny = y + thumbH + 34;
			for (const n of byFrame[i]) { items[`n:${n.id}`] = { x: c * CELL_W, y: ny }; ny += noteH(n) + 10; }
			tallest = Math.max(tallest, ny - y);
		}
		y += Math.max(tallest, CELL_H) + 40;
	}
	let ly = 0;
	for (const n of loose) { items[`n:${n.id}`] = { x: -NOTE_W - 60, y: ly }; ly += noteH(n) + 10; }
	return items;
}

export default function ReferenceBoard({ id, frames, notes, board, beats, update, addNote, openFrame }) {
	const [view, setView] = useState(board?.view ?? { x: 340, y: 60, z: 0.6 });
	// Frame width / height, read from the first thumbnail that loads.
	const [ratio, setRatio] = useState(0.5625);
	const [editing, setEditing] = useState(null);
	const wrapRef = useRef(null), drag = useRef(null);
	const fallback = useMemo(() => defaultLayout(frames, notes, ratio), [frames, notes, ratio]);
	const pos = (key) => board?.items?.[key] ?? fallback[key] ?? { x: 0, y: 0 };

	useEffect(() => {
		const el = wrapRef.current; if (!el) return undefined;
		const onWheel = (e) => {
			e.preventDefault();
			const rect = el.getBoundingClientRect();
			const px = e.clientX - rect.left, py = e.clientY - rect.top;
			setView((v) => {
				const z = Math.min(3, Math.max(0.15, v.z * Math.exp(-e.deltaY * 0.0015)));
				return { x: px - ((px - v.x) * z) / v.z, y: py - ((py - v.y) * z) / v.z, z };
			});
		};
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => el.removeEventListener("wheel", onWheel);
	}, []);
	// Save the view a moment after it stops changing.
	useEffect(() => {
		const timer = setTimeout(() => { if (JSON.stringify(view) !== JSON.stringify(board?.view)) update((d) => ({ ...d, board: { ...(d.board ?? {}), items: d.board?.items ?? {}, view } })); }, 800);
		return () => clearTimeout(timer);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [view]);

	const startPan = (e) => {
		if (e.button !== 0 || e.target !== e.currentTarget) return;
		drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, v: view };
		e.currentTarget.setPointerCapture(e.pointerId);
	};
	const startItem = (e, key) => {
		if (e.button !== 0 || e.target.closest("textarea, select, button")) return;
		e.stopPropagation();
		drag.current = { kind: "item", key, sx: e.clientX, sy: e.clientY, p: pos(key), moved: false };
		wrapRef.current.setPointerCapture(e.pointerId);
	};
	const onMove = (e) => {
		const d = drag.current; if (!d) return;
		const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
		if (d.kind === "pan") { setView({ ...d.v, x: d.v.x + dx, y: d.v.y + dy }); return; }
		if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
		const next = { x: Math.round(d.p.x + dx / view.z), y: Math.round(d.p.y + dy / view.z) };
		d.last = next;
		const el = wrapRef.current.querySelector(`[data-key="${CSS.escape(d.key)}"]`);
		if (el) el.style.transform = `translate(${next.x}px, ${next.y}px)`;
	};
	const onUp = () => {
		const d = drag.current; drag.current = null;
		if (d?.kind === "item" && d.moved && d.last) update((doc) => ({ ...doc, board: { ...(doc.board ?? {}), items: { ...(doc.board?.items ?? {}), [d.key]: d.last } } }));
	};
	const toBoard = (e) => { const r = wrapRef.current.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z }; };
	const newNoteAt = (e) => {
		if (e.target !== e.currentTarget) return;
		const at = toBoard(e);
		const note = addNote("note", null, { text: "" });
		update((doc) => ({ ...doc, board: { ...(doc.board ?? {}), items: { ...(doc.board?.items ?? {}), [`n:${note.id}`]: { x: Math.round(at.x), y: Math.round(at.y) } } } }));
		setEditing(note.id);
	};
	const patch = (noteId, p) => update((d) => ({ ...d, notes: d.notes.map((n) => (n.id === noteId ? { ...n, ...p, updatedAt: new Date().toISOString() } : n)) }));
	const resetLayout = () => update((d) => ({ ...d, board: { items: {}, view: { x: 340, y: 60, z: 0.6 } } }));

	return (
		<div className="rf-board-wrap">
			<div className="rf-board-tools">
				<span className="rf-hint">Drag frames and notes anywhere · drag empty space to pan · wheel to zoom · double click empty space for a note · double click a frame to open it</span>
				<button type="button" className="rf-btn" onClick={() => setView({ x: 340, y: 60, z: 0.6 })}><FiMaximize /> Fit</button>
				<button type="button" className="rf-btn" onClick={resetLayout}>Reset layout</button>
			</div>
			<div ref={wrapRef} className="rf-board" onPointerDown={startPan} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={newNoteAt}>
				<div className="rf-board-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
					{frames.map((f) => {
						const p = pos(`f:${f.key}`);
						return (
							<div key={`f:${f.key}`} data-key={`f:${f.key}`} className={"rf-bframe" + (f.type === "cut" ? " cut" : "")} style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
								onPointerDown={(e) => startItem(e, `f:${f.key}`)} onDoubleClick={(e) => { e.stopPropagation(); openFrame(f.t); }}>
								<img src={fileUrl(id, f.file)} alt="" draggable={false} onLoad={(e) => { const r = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight; if (r && Math.abs(r - ratio) > 0.01) setRatio(r); }} />
								<span>{f.type === "cut" ? `Scene ${f.scene} · ` : ""}{clock(f.t)}</span>
							</div>
						);
					})}
					{notes.map((n) => {
						const p = pos(`n:${n.id}`);
						const beat = beats.find((b) => b.id === n.beat);
						return (
							<div key={`n:${n.id}`} data-key={`n:${n.id}`} className={`rf-bnote k-${n.kind}` + (n.from === "claude" ? " claude" : "")} style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
								onPointerDown={(e) => startItem(e, `n:${n.id}`)} onDoubleClick={(e) => { e.stopPropagation(); setEditing(n.id); }}>
								<header>
									<b>{KINDS.find((k) => k.id === n.kind)?.label}</b>
									<span>{clock(n.t)} · {n.from === "claude" ? "Claude" : "You"}</span>
									<button type="button" className="rf-icon sm danger" title="Delete" onClick={() => update((d) => ({ ...d, notes: d.notes.filter((x) => x.id !== n.id) }))}><FiTrash2 /></button>
								</header>
								{editing === n.id
									? <textarea autoFocus value={n.text} onChange={(e) => patch(n.id, { text: e.target.value })} onBlur={() => setEditing(null)} />
									: <p>{n.text || "Double click to write"}</p>}
								{beat && <footer>For {beat.from} to {beat.to} s · {beat.name}</footer>}
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
}
