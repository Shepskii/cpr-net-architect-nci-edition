# NET Architect (NCI Edition)

Interactive Cyberpunk RED NET architectures for Foundry VTT, played in a shared window while the Netrunner's token stays on the scene. This is a fork of [NET Architect](https://github.com/SleepingM4n/cpr-net-architect) 0.6.1 by the NET Architect contributors, made for tables that also use [Night City Investments](https://github.com/Shepskii/night-city-investments). It installs alongside the original under its own id, `cpr-net-architect-nci-edition`, with its own settings, storage and network channel.

[Download the latest release](https://github.com/Shepskii/cpr-net-architect-nci-edition/releases/latest) · [Simple manual](docs/QUICK-START.md) · [Detailed reference](docs/REFERENCE.md) · [Report an issue](https://github.com/Shepskii/cpr-net-architect-nci-edition/issues)

## What this edition adds

- **Jack in at an access point:** link any token to an architecture. A player with their Netrunner selected right-clicks it and chooses **Jack in**. That includes a hidden access point once [Pneuma's Scene Tools](https://github.com/GMPneuma/PneumaSceneTools) has revealed it to them.
- **Your own art on the NET map:** node tiles (images or animated videos) and a background, from folders you choose, in the editor and the Live NETRUN window. The Cyberpunk RED system's own NET tiles work out of the box. No art ships with the module.
- **One look with Night City Investments:** the same palette, type and cards, and it follows a [Pneuma's Visual Tools](https://github.com/GMPneuma/PneumaVisualTools) skin when one is on.
- **Windows that close when a player is done:** a player's NET windows close when they jack out or when the run ends.
- **Hooks for other modules:** run started, runner left, run ended and item taken, plus a call to add loot to a live run. Night City Investments uses them for its real NET runs.
- **A fix:** the Live NETRUN window no longer stops updating when a runner jacks in.

Everything else NET Architect does works as before.

## Install

In Foundry Setup, open **Add-on Modules → Install Module**, paste this manifest URL, and install:

```text
https://github.com/Shepskii/cpr-net-architect-nci-edition/releases/latest/download/module.json
```

Enable **NET Architect (NCI Edition)** in your world, then reload every client. Connect through HTTPS, or turn on the optional HTTP compatibility mode below.

**Needs:** Foundry v12 (verified 12.343) and Cyberpunk RED Core v0.92.4.

**Works with, all optional:** Night City Investments, Pneuma's Scene Tools (hidden access points) and Pneuma's Visual Tools (skins).

## Moving over from NET Architect

- **Your architectures come with you:** the first time the GM loads a world with this edition, it copies every NET Architect architecture into its own storage, keeping their ids. NET Architect's own storage is only read, never changed.
- **Copying again later:** **Game Settings → NET Architect (NCI Edition) → Copy from NET Architect** copies any you've made in the original since. Architectures already here are never overwritten.
- **Exported files:** JSON exported from NET Architect imports here too.
- **Running both:** you can keep both modules installed. If both are active, the GM is warned once, because you'd see two NET buttons; disable one of them.

## Access points

1. **Link a token:** as the GM, open the token's HUD and click the plug icon. Choose the architecture and **Link**. The same button changes or removes the link.
2. **Jack in:** a player selects their Netrunner, right-clicks the access point and chooses **Jack in**. They don't need to own the token.
3. **Hidden access points:** with Pneuma's Scene Tools, an access point you keep hidden works for a player once Scene Tools has revealed it to them. They right-click its marker. Players it hasn't been revealed to get nothing.
4. **The checks:**
   - a Netrunner selected, on the same scene;
   - within **Access point reach**;
   - no run already going;
   - your approval, when **GM approves jack in** is on.

   The HUD's Jack in icon greys out and says why when a check fails. An approval left unanswered for 100 seconds counts as declined.

A character counts as a Netrunner when their CPR sheet's active NET role has a rank above 0, as in NET Architect.

## Art on the NET map

NET runs stay in the module's window. The map in the architecture editor and the Live NETRUN window shows your art; nothing goes on a Foundry scene.

- **Two optional settings:** **Tile art folder** and **Scene backgrounds folder**, chosen with Foundry's folder picker. Left empty, the map keeps its plain look.
- **Node tiles:** a file in the tile art folder matches a node type by the start of its name, for example `password.webp` or `blackice-2.png`. Videos (`.webm`, `.mp4`) play muted and looping.
  - **On the card:** the whole tile shows on the left of the node's card, with the node's type, name and status beside it.
  - **Several for one type:** each node gets one at random the first time it's drawn, and keeps it.
  - **Choosing by hand:** **Node image** in the editor picks any file from the folder for one node.
- **The system's own tiles:** point the Tile art folder at `systems/cyberpunk-red-core/tiles/netarch/WebM` (animated) or `systems/cyberpunk-red-core/tiles/netarch/WebP`.

  | Node type | Tile |
  | --- | --- |
  | access | Root |
  | password, file, control, blackice, demon | Password, File, ControlNode, BlackIce, Demon |
  | data, objective, custom | none from the system |

- **Background:** in the editor, **Name / Background** offers the backgrounds folder's images, plus **None**. It shows behind the map for the GM, runners and observers.
- **Undiscovered nodes show no art.** They keep the UNKNOWN look, and a player's client isn't even sent their image.

## The look

- **Windows:** this edition's windows, dialogs and chat cards use Night City Investments' look.
- **With Visual Tools:** when a Pneuma's Visual Tools skin is on, they take the skin's colours, as Night City Investments' windows do.
- **Fonts:** it uses Night City Investments' fonts when they're loaded, and falls back to monospace otherwise.

NET Architect's Red and 2077 themes are gone. An architecture saved with a theme simply ignores it.

## Settings

New in this edition:

| Setting | Default | |
| --- | --- | --- |
| Access point reach | 2 | Scene units from the access point. 0 is anywhere on its scene. |
| GM approves jack in | On | You approve or decline each jack in at an access point. |
| Tile art folder | empty | Node tiles, matched by file name. |
| Scene backgrounds folder | empty | Backgrounds offered in the editor. |
| Copy from NET Architect | (button) | Copies architectures from the original you don't have here yet. |

NET Architect's own settings (observers, chat messages, auto-open, Jack Out confirmation, logs, control-node automation, sounds, effects, reduced motion, intensity, UI scale, window position, HTTP mode) work as before. The theme setting is removed.

## Playing a NET run

1. **Prepare the runner:** give the player ownership of their character, and set its active NET role, Cyberdeck and installed Programs in CPR.
2. **Build or import an architecture:** open **NET Architect** from the token controls or the Settings sidebar. Import `examples/kiroshi-warehouse.json`, or build a network.
3. **Add content:** attach your world's ICE, Items, journals and controls, then save. Share player attachments, and grant the documents' own permissions.
4. **Start the run:** choose **START NETRUN** and select the runner, or let the player jack in at an access point. Then the player presses **JACK IN**.
5. **Move through the NET:** select an adjacent node, choose **ATTEMPT ACCESS** and roll, then **MOVE HERE**. At a cleared node, **Take Item** collects loot and **Read** opens a journal.
6. **Fight:** **NET COMBAT** targets ICE, rolls attacks and defences, and lets the GM confirm hits and apply final damage.
7. **Jack out:** **JACK OUT** leaves the run, and the GM's **END NETRUN** ends it.

> **Before playing:** set the runner's NET Action budget when you start the run, or use **Set / Reset Budget** in the GM view. See the [setup steps](docs/QUICK-START.md#1-prepare-the-runner-and-net-points).

**Further reading:**
- the [simple manual](docs/QUICK-START.md) and the [detailed reference](docs/REFERENCE.md) cover the rest of NET Architect: multiple runners, observers, NPC Netrunners and Demons, Black ICE, control nodes and the API;
- [known limitations](docs/KNOWN-LIMITATIONS.md);
- the original [example video](https://github.com/SleepingM4n/cpr-net-architect/releases/download/v0.2.1/net-architect-demo.mp4).

One NETRUN per world, and an active GM is needed to authorise actions.

## For module authors: run hooks and live run items

These let another module follow a run and add to it without reading the saved session. The original API (`startNetrun`, `getActiveSession` and the rest; see the [reference](docs/REFERENCE.md#api-and-hooks)) is unchanged. `jackIn(token)` runs the access point checks and starts a run there.

### Hooks

The authoritative GM fires these after it saves a change to the run, and sends them to every other connected client, which fires them too. Each fires once per change; reloading or a GM handover doesn't fire them again.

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
- **Who sees it:** `visible: true` shows it to the runner. The default, `false`, keeps it GM-only. A player also needs at least Limited permission on the Item to see and take it.
- **Taking it:** it's taken like any other attachment, and fires `itemTaken`.
- **Refusals:** the call must run on the authoritative GM's client (Foundry's active GM, `game.users.activeGM`: a connected full GM before an Assistant GM) during a run. Otherwise it throws with a clear message, as it does for an unknown node or a uuid that isn't an Item.

## Optional HTTP compatibility mode

HTTPS remains the default and recommended connection. If your host only provides HTTP:

1. **Turn it on:** as the GM, open **Game Settings → Configure Settings → NET Architect (NCI Edition)** and enable **HTTP compatibility mode (less secure connection)**.
2. **Reload everyone:** reload every GM, player and observer client, so they all use the same transport.

Compatibility mode uses the bundled **TweetNaCl.js 1.0.3** to encrypt and authenticate the module's messages. HTTP still can't protect Foundry's login or stop an interceptor from changing the code loaded over it, so use HTTPS when you can.

## Licence and credit

MIT. The original NET Architect is by the NET Architect contributors, and this edition keeps their copyright notice alongside its own; see [LICENSE](LICENSE). TweetNaCl.js is public domain (see `scripts/vendor/`).

This is an independent community module. It doesn't bundle Cyberpunk RED rules, the CPR system or Foundry VTT, and it ships no art.

**Development:** run `npm test` and `npm run check`. No install step is needed.
