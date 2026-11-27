# NET Architect (NCI Edition)

A fork of [NET Architect](https://github.com/SleepingM4n/cpr-net-architect) 0.6.1 by NET Architect contributors (MIT), for use with Night City Investments. It installs alongside the original under its own id, `cpr-net-architect-nci-edition`, with its own settings, flags, socket and private pack. Everything below is the original module's documentation unless it says otherwise; the full README for this edition comes with v1.0.0.

## Your own art on the NET map

This edition can dress the NET map with your art. It ships none. NET runs stay in the module's window: the map in the architecture editor and the Live NETRUN window shows the art, and nothing goes on a Foundry scene.

- **Two optional world settings**, each chosen with Foundry's folder picker: **Tile art folder** and **Scene backgrounds folder**. Left empty, the map keeps its plain look.
- **Node images:** an image in the tile art folder matches a node type by the start of its file name, for example `password.webp` or `blackice-2.png`. It fills the node's card, and the node's type, name and status sit over it on a dark band. With several images for one type, each node gets one at random the first time it's drawn, and keeps it. In the editor's node settings, **Node image** lets you choose any image from the folder for that node instead. A node with no matching image looks as it always has.
- **Animated tiles and the system's own art:** tiles can be videos as well as images (`.webm`, `.mp4`), played muted and looping. The Cyberpunk RED system ships NET tiles you can point the folder at: `systems/cyberpunk-red-core/tiles/netarch/WebM` (animated) or `.../WebP`. Its "Root" tile is used for access nodes, and Password, File, ControlNode, BlackIce and Demon match those types.
- **Background:** in the editor, **Name / Background** offers the backgrounds folder's images, plus **None**. The background shows behind the map in the editor and in the Live NETRUN window, for the GM, runners and observers.
- **Undiscovered nodes show no art.** They keep the UNKNOWN look, and a player's client isn't sent the image of a node they haven't found.

## For module authors: run hooks and live run items

This edition adds hooks and an API call so another module can follow a run and add to it without reading the saved session. The original API (`startNetrun`, `getActiveSession` and the rest, see the [reference](docs/REFERENCE.md#api-and-hooks)) is unchanged.

### Hooks

The authoritative GM fires these after it saves a change to the run, and sends them to every other connected client, which fires them too. Each fires once per change; reloading or a GM handover does not fire them again. Payloads are plain data except `item`.

| Hook | When | Payload |
| --- | --- | --- |
| `cprNetArchitectNci.runStarted` | A run starts, and again for each player Netrunner the GM adds to it later (same `sessionId`). | `{ sessionId, architectureId, actorUuid, userId }` |
| `cprNetArchitectNci.itemTaken` | A runner takes an item from a node. | `{ sessionId, nodeId, attachmentId, sourceUuid, itemUuid, actorUuid, userId, item }` |
| `cprNetArchitectNci.runnerLeft` | A runner jacks out, or is still in the run when it ends. With several runners it fires for each. | `{ sessionId, actorUuid, userId, failedNodeIds, compromisedNodeIds, itemsTaken }` |
| `cprNetArchitectNci.runEnded` | The run ends. Fires once, after any `runnerLeft`. | `{ sessionId }` |

- `actorUuid` and `userId` are the runner's Actor and player.
- `sourceUuid` is the Item attached to the node. `itemUuid` is the copy created on the runner's Actor, and `item` is that Item, resolved on each client (`null` if it can't be found there).
- `failedNodeIds` are the nodes this runner failed. `compromisedNodeIds` are the run's compromised nodes, which the run shares between runners.
- `itemsTaken` lists what this runner took: `[{ nodeId, attachmentId, sourceUuid, itemUuid }]`.

```js
Hooks.on("cprNetArchitectNci.runnerLeft", ({ sessionId, actorUuid, failedNodeIds, itemsTaken }) => {
  // settle your side of the run
});
```

### Adding an item to the live run

A run works on a copy of the architecture made when it starts. To add loot after that:

```js
const net = game.modules.get("cpr-net-architect-nci-edition").api;
const attachmentId = await net.addRunItem(nodeId, itemUuid, { visible: true });
```

- **Where it goes:** the Item is attached to that node in the live run only. The saved architecture is unchanged.
- **Who sees it:** `visible: true` shows it to the runner, like a Player-visible attachment. The default, `false`, keeps it GM-only. A player also needs at least Limited permission on the Item to see and take it.
- **Taking it:** it is taken like any other attachment, and fires `itemTaken`.
- **Refusals:** the call must run on the authoritative GM's client (the lowest connected GM user ID) during a run. Otherwise it throws with a clear message, as it does for an unknown node or a uuid that isn't an Item.
- **Result:** it resolves to the new attachment's id.

**New in 0.6.1:** Jack Out removes the player from the runner roster and frees their slot. They become a read-only observer until the GM adds them again. See the [Jack Out guide](docs/LOCAL-TEST-0.6.1.md).

**New in 0.6.0:** up to six player Netrunners in one Architecture, each with independent movement, discovery, Programs and rolls. Use **Add Player Netrunner** and **Switch Netrunner** in the live view. See the [multi-player guide](docs/LOCAL-TEST-0.6.0.md).

**New in 0.5.1:** fixes intermittent architecture saving, verifies stored changes, and preserves edits during slow or failed saves. See the [save-fix testing guide](docs/LOCAL-TEST-0.5.1.md).

**New in 0.5.0:** configurable login names, multiple NPC Netrunner/Demon placements and movement, two-line node names, and a window-focus fix. See the [new controls and testing guide](docs/LOCAL-TEST-0.5.0.md).

Interactive **Cyberpunk RED NET Architectures** for **Foundry VTT 12.343** and **Cyberpunk RED – CORE v0.92.4**. Explore a branching network in a synchronized popup while the Netrunner's physical Token stays on the tactical Scene.

[Download the latest release](https://github.com/Shepskii/cpr-net-architect-nci-edition/releases/latest) · [Simple manual](docs/QUICK-START.md) · [Detailed reference](docs/REFERENCE.md) · [Report an issue](https://github.com/Shepskii/cpr-net-architect-nci-edition/issues)

## What it does

- **Build branching architectures:** visual editor, drag/zoom/pan, custom nodes, connections, JSON import/export, and reusable saved networks.
- **Explore together:** player Jack In, separate virtual movement, hidden nodes, discovery, challenge DVs, retries, and success/failure feedback.
- **Let the player roll:** native CPR Interface and Program dialogs run on the player's client, with ordinary CPR results in chat. The GM applies challenge outcomes.
- **Collect and read:** take shared Item attachments into the runner's sheet and read permitted journal text and images inside the popup.
- **Fight inside the module:** runner/ICE targeting, native attack/defense/damage rolls, and a combat log where the GM confirms hits and applies final damage.
- **Customize and move Black ICE:** encounter-only stats, REZ and Program copies; GM movement along the architecture connections. Source Actors and Items stay unchanged.
- **Control visibility and access:** distant node markers with connections shown only at the current adjacent node; per-node bypass allows travel without cracking or unlocking rewards.
- **Keep GM control:** reveal/hide/clear nodes, move the runner, broadcast to selected observers, reset/end runs, and reconnect to persisted sessions.
- **Connect to the physical map:** configured doors, lights, sounds, Tiles, Tokens, and explicitly approved Macros.
- **One look:** Night City Investments' windows, fonts and chat cards, following a Pneuma's Visual Tools skin when one is on; sound/effect options and reduced motion.

## Example video

Watch the supplied gameplay demonstration:

https://github.com/user-attachments/assets/fb701afc-f862-4879-9e79-399366e65a26

[NET Architect example video](https://github.com/SleepingM4n/cpr-net-architect/releases/download/v0.2.1/net-architect-demo.mp4)

## Install

In Foundry Setup, open **Add-on Modules → Install Module**, paste this manifest URL, and install:

```text
https://github.com/Shepskii/cpr-net-architect-nci-edition/releases/latest/download/module.json
```

Enable **NET Architect (NCI Edition)** in your CPR world's **Manage Modules**, then reload every client. On a hosting service, use its custom manifest installer; alternatively extract the release ZIP so the final path is `Data/modules/cpr-net-architect-nci-edition/module.json`. Connect through HTTPS, or explicitly enable the optional HTTP compatibility mode below.

## Before playing: configure NET points

> **Required setup:** set NET points usage before entering the Architecture. In the hosted setup used for the demonstration, leaving this unconfigured prevents the player from doing anything in the Architecture. Set the runner's NET Action budget when starting the run, or use **Set / Reset Budget** in the GM view. See the [setup steps](docs/QUICK-START.md#1-prepare-the-runner-and-net-points).

## First run

1. Give the player ownership of their Character. Configure its active NET Role, Cyberdeck, and installed Programs in CPR.
2. Open **NET Architect** from the Token controls or Settings sidebar. Import `examples/kiroshi-warehouse.json` or create a network.
3. Add your world's ICE, Items, journals, and controls, then save. Share player attachments and grant native document permissions.
4. Choose **START NETRUN**, select the runner, configure NET points/NET Action usage, and have the player press **JACK IN**.
5. Select an adjacent signal, **ATTEMPT ACCESS**, roll, and then **MOVE HERE** after resolving it. At a cleared current node, **Take Item** collects rewards; **Read** opens a journal in the popup.
6. Open **NET COMBAT** to target nearby ICE, roll attacks and defenses, and let the GM confirm hits and apply final damage. See the [combat manual](docs/QUICK-START.md#5-programs-ice-and-net-combat).
7. **JACK OUT** ends the run. Closing the window only closes that user's view.

## Compatibility and scope

Version **0.5.0** targets the exact versions above. No mandatory extra module or build step is required. One active NETRUN per world is supported. An active GM is required to authorize actions. The module's NET Action counter is bookkeeping; it does not itself enforce an action allowance.

Player rolls use CPR and ordinary Foundry client dice trust. NET Combat applies the final damage entered by the GM to encounter REZ or the runner’s real HP/Program REZ. Hit decisions, reductions, special effects, action economy, Pathfinder breadth, ICE pursuit and unsafe Jack Out remain GM-adjudicated. See [known limitations](docs/KNOWN-LIMITATIONS.md).

This build passed **54 automated tests** and browser UI checks using mocked Foundry services. The author supplied the demonstration video; the development environment has not independently validated a live hosted multiplayer session. See the [hosted checklist](docs/TEST-CHECKLIST.md).

## Development

```sh
node --test tests/*.test.js
node tests/check.mjs
```

No npm install is required. Code is provided under the [MIT license](LICENSE). This independent community module does not bundle Cyberpunk RED rules, the CPR system, or Foundry VTT software. The demonstration video is user-supplied; game content shown remains the property of its respective owners.

## Optional HTTP compatibility mode

HTTPS remains the default and recommended connection. If your host only provides HTTP:

1. Install NET Architect **0.3.0 or later** on the server.
2. As GM, open **Game Settings → Configure Settings → NET Architect**. This setting is available even if NET Architect reports that synchronization could not start.
3. Enable **HTTP compatibility mode (less secure connection)** and save.
4. **Reload every GM, player, and observer client.** The world setting makes all clients use the same transport, including those connecting through HTTPS.
5. Reopen NET Architect or rejoin the run. To return to default mode, disable the toggle and reload everyone again.

Compatibility mode uses bundled **TweetNaCl.js 1.0.3** (Curve25519/XSalsa20-Poly1305) for encrypted, authenticated module messages. No CDN or plaintext fallback is used. GM authority, discovery filtering, replay rejection, and private card delivery stay in place. Browser `crypto.getRandomValues` remains required; the mode does not depend on `crypto.subtle` or `crypto.randomUUID`.

**HTTP is still less secure:** an interceptor can modify the JavaScript or public-key documents loaded over HTTP, defeating application-level encryption. Foundry login, ordinary chat, and other traffic outside the module transport are not protected by this option. Use HTTPS when available. If you see a transport-mode mismatch after changing the toggle, reload all clients. No server proxy changes are needed to use this option.
