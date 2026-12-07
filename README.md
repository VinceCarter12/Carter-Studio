<p align="center">
  <img src="docs/images/carter-studio-logo.svg" alt="Carter Studio" width="160">
</p>

<h1 align="center">Carter Studio</h1>

<p align="center">
  Previs in the browser for our video and story work.<br>
  Block the scene in 3D, pose the characters, set the camera and cuts,<br>
  study reference videos frame by frame, then make the shot.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue"></a>
  <img alt="Node 22.19+" src="https://img.shields.io/badge/node-22.19%2B-brightgreen">
</p>

## What it does

| Page | For |
| --- | --- |
| **Stage** | Block the scene: sets, props, characters |
| **Pose** | Pose each character, joint by joint |
| **Camera** | Lenses, camera moves and cuts on a timeline |
| **Motion** | Body motion for the characters |
| **Sculpt** | Make simple props and figures |
| **Reference** (key 6) | Upload reference videos, view them one frame per second or per scene cut, and write notes beside each frame |

## Reference page

Upload one or many reference videos, filter them, and open any video to see every frame with its notes.
Frames come in two ways: one frame per second, or one frame per scene change (cuts, transitions, new topic).
Notes sit beside each frame and on a free board you can drag around. A note marked **Make this scene**
is a build request: the agent reads it and blocks that scene in the studio.

<p align="center">
  <img src="docs/images/screens/reference-frames.jpg" alt="Reference page: frames of a video with notes beside them" width="100%">
</p>

<p align="center">
  <img src="docs/images/screens/reference-board.jpg" alt="Reference board: notes and frames placed freely" width="100%">
</p>

## Our changes

- The Reference page, with frame by frame notes and the free board
- Frame notes on the timeline, saved per project for the agent to read
- A new gizmo: move arrows, rotate rings and a white centre circle
- The Carter Studio name, logo and look

<p align="center">
  <img src="docs/images/screens/gizmo.png" alt="The move and rotate gizmo" width="48%">
  <img src="docs/images/screens/timeline-notes.png" alt="Frame notes on the timeline" width="48%">
</p>

## Run it

You need Node.js 22.19 or newer and a Chromium browser.

```bash
git clone https://github.com/VinceCarter12/Carter-Studio.git
cd Carter-Studio
npm install
npm run dev
```

The studio opens at `http://127.0.0.1:5180/app/`. On Windows you can also double click `dev-dynamiq.cmd`,
which starts it on port 5190 with the Reference page storage set up. Details are in
[`DYNAMIQ-README.md`](DYNAMIQ-README.md).

## Docs

| Read | For |
| --- | --- |
| [`DYNAMIQ-README.md`](DYNAMIQ-README.md) | Our setup, the Reference page and frame notes |
| [`docs/agent-cli.md`](docs/agent-cli.md) | The agent, model providers, sessions |
| [`mcp/README.md`](mcp/README.md) | MCP tools and the live protocol |
| [`docs/studio-ui-ia.md`](docs/studio-ui-ia.md) | Every control and where it lives |
| [`docs/privacy.md`](docs/privacy.md) | Telemetry and how to turn it off |

## Credit and license

Carter Studio is a modified version of [CozyClay](https://github.com/HaD0Yun/CozyClay) 3.3.7 by Doyun
at NomaDamas, used under the GNU Affero General Public License, version 3 or later. The CozyClay code
keeps its authors' copyright; our changes are released under the same license.

See [`LICENSE`](LICENSE), [`LICENSING.md`](LICENSING.md) and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
The source code for this version is at https://github.com/VinceCarter12/Carter-Studio.
