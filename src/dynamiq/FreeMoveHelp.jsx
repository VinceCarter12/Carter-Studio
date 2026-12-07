// DynamIQ: the Shortcuts card over the 3D view, with the Free move switch.
import { useState } from "react";
import { setFreeMove, useFreeMove } from "./free-move.js";
import "./dynamiq.css";

const FREE_ROWS = [
	["Left drag (empty space)", "Look around"],
	["W A S D", "Move (mouse over the 3D view)"],
	["Q / E", "Down / up"],
	["Shift", "Faster"],
	["Right drag", "Look around (WASD while held)"],
	["Middle drag", "Pan"],
	["Alt + left drag", "Orbit the selection"],
	["Wheel", "Dolly in / out"],
	["F", "Frame the selection"],
	["Ctrl+Z / Ctrl+Shift+Z", "Undo / Redo"],
];
const STOCK_ROWS = [
	["Right drag", "Look around"],
	["Right held + W A S D", "Move"],
	["Right held + Q / E", "Down / up"],
	["Middle drag", "Pan"],
	["Alt + left drag", "Orbit the selection"],
	["Wheel", "Dolly in / out"],
	["W / E / R", "Move / Rotate / Scale tool"],
	["Ctrl+Z / Ctrl+Shift+Z", "Undo / Redo"],
];

export default function FreeMoveHelp() {
	const free = useFreeMove();
	const [open, setOpen] = useState(false);
	const rows = free ? FREE_ROWS : STOCK_ROWS;
	return (
		<div className="dq-move-help" data-testid="dynamiq-free-move">
			{open && (
				<div className="dq-move-card" role="dialog" aria-label="Shortcuts">
					<div className="dq-move-card-head">
						<strong>Shortcuts</strong>
						<button type="button" className="dq-icon" aria-label="Close shortcuts" onClick={() => setOpen(false)}>×</button>
					</div>
					<table><tbody>{rows.map(([keys, what]) => <tr key={keys}><td><kbd>{keys}</kbd></td><td>{what}</td></tr>)}</tbody></table>
					<p>{free ? "Free move is on. W / E / R tools: use the toolbar, or move the mouse off the 3D view." : "Free move is off: stock bindings."}</p>
				</div>
			)}
			<div className="dq-move-bar">
				<button type="button" className={"dq-btn" + (free ? " primary" : "")} aria-pressed={free}
					title="Free move: left drag looks around, WASD and Q / E move while the mouse is over the 3D view"
					onClick={() => setFreeMove(!free)}>Free move {free ? "on" : "off"}</button>
				<button type="button" className={"dq-btn" + (open ? " on-soft" : "")} aria-expanded={open} onClick={() => setOpen(!open)}>Shortcuts</button>
			</div>
		</div>
	);
}
