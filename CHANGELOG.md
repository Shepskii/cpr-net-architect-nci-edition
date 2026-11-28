# 1.1.0

- The authority GM, the client that runs NETRUNs and fires the module's hooks, is now Foundry's own `game.users.activeGM`: a full GM before an Assistant GM. Before, it was the connected GM with the lowest user id, so with an Assistant GM online it could differ from the client Night City Investments and Foundry use. With one GM online nothing changes. Update Night City Investments to 0.30.1 alongside.
- The NET button in the scene controls is added in both Foundry v12's and v13's formats, ready for the move to v13. The module still runs on v12.

# 1.0.0 (NET Architect (NCI Edition))

The first release of this fork of NET Architect 0.6.1, under its own id, `cpr-net-architect-nci-edition`.

- Install alongside NET Architect; architectures are copied over on first load, and **Copy from NET Architect** copies again later. NET Architect's JSON imports.
- Fix: the Live NETRUN window keeps updating after a runner jacks in.
- Jack in at any token linked as an access point, including hidden ones Pneuma's Scene Tools has revealed to the player. Settings: Access point reach (2), GM approves jack in (on).
- The GM's own art on the NET map: node tiles (images or videos) and a background, from two folder settings. Undiscovered nodes show none.
- Night City Investments' look, following Pneuma's Visual Tools skins; the Red and 2077 themes are removed.
- A player's NET windows close at jack out and when the run ends.
- Hooks `cprNetArchitectNci.runStarted`, `runnerLeft`, `runEnded`, `itemTaken`; API `addRunItem` and `jackIn`.
- Saving an architecture removes fields an earlier version stored, so the save check no longer fails after an upgrade.

# 0.6.1

- Remove a player Netrunner from the roster on Jack Out, freeing their slot immediately.
- Keep the departed player as a read-only observer; only GM re-admission restores Jack In and runner controls.
- Clear pending rolls, ICE targets and unresolved damage aimed at the departed runner.
- Preserve an empty observer feed when the last runner leaves, including across reloads; the GM can add a new runner or end the run.
- Preserve other players' positions and progress. Re-added runners start at the entry with fresh individual state.

# 0.6.0

- Add up to six player Netrunners to one Architecture, with unique Actors/users and ownership/positive NET Role validation for additional runners.
- Give each runner independent Jack In/Out, position, discovery, failed attempts, Cyberdeck, action tracking, combat target and pending rolls.
- Share cracked nodes, bypasses, NPCs, Black ICE encounters and once-per-run Item pickups.
- Add GM runner selection to the Architecture and NET Combat windows.
- Show teammates only at discovered locations and keep their inventory private.
- Bind ICE targets and confirmed damage to the correct character after GM selection changes.
- Persist all runners through reconnects; migrate legacy encounters; reset/end the group through GM controls.
- Preserve the verified architecture saving fixes from 0.5.1.

# 0.5.1

- Reacquire current compendium documents before saving, avoiding stale storage references after long editing sessions.
- Read back the stored architecture and verify its contents before reporting success.
- Serialize saves to prevent overlapping writes and duplicate entries from the same client.
- Preserve edits made while a save is pending, and keep them marked unsaved.
- Keep failed saves open with a persistent error and allow retrying Save Architecture.
- Read node fields from the displayed node's ID to avoid applying them to another node during selection changes.
- Add seven save regression tests; all 61 automated tests pass. Hosted Foundry testing is still required.

# 0.5.0

- Rename the login datafort heading with the architecture name; blank names default to Night City Datafort.
- Add multiple NPC Netrunner and Demon Actor placements to templates or live runs, with independent connected movement and GM visibility controls.
- Persist placements through reconnects and support import/export, duplication and reset.
- Wrap node names to two lines.
- Preserve the front window during synchronized NETRUN/NET Combat updates and preserve panel scrolling.
- Publish the module ZIP, installation manifest, checksum and updated manual on GitHub.

# 0.4.0

- Always-visible node markers with connections limited to the runner's current incident edges.
- Template and live GM bypass toggles: pass through without cracking or unlocking rewards/controls.
- NET Combat popup with mutual targeting, native player/ICE rolls and GM-confirmed hits and final damage.
- Encounter-only Black ICE stats, current/max REZ and copied Programs; original Actors and Items unchanged.
- GM-controlled ICE movement along graph connections, persisted positions and target clearing.
- Apply confirmed damage to encounter REZ or real runner HP/Program REZ, with duplicate-application protection.
- Preserve player chat rolls, Item pickup, inline journals and optional HTTP compatibility.
- Restore legacy ICE safely; extend automated tests and manual hosted acceptance checks.

# 0.3.0

- Add a GM-only world HTTP compatibility toggle, off by default and requiring all clients to reload.
- Bundle TweetNaCl.js for encrypted, authenticated synchronization without HTTPS-only WebCrypto APIs; retain the default AES-GCM transport when disabled.
- Generate secure UUIDs on HTTP using crypto.getRandomValues.
- Give actionable startup and mode-mismatch errors; document connection limitations and setup.
- Preserve existing NET gameplay, GM controls, discovery filtering and private chat delivery.

# 0.2.1

- GitHub distribution manifest and release download URLs.
- Capabilities overview, simple manual, and demonstration video link.
- Prominent hosted NET points setup guidance.
- Corrected outdated start-dialog text about player roll dialogs.
- Gameplay behavior unchanged from 0.2.0.

# 0.2.0

- Player-side native Interface and Program roll dialogs with ordinary CPR chat cards.
- One-use GM roll grants, chat-author verification, cancellation, and private DV resolution.
- Take shared Item attachments into the runner sheet once per run; preserve source Items.
- Read permitted journal text and image pages inside the NET popup.
- Existing architecture data, GM controls, discovery, and virtual movement preserved.

# Changelog

## 0.1.0 — 2026-09-07

- Inspected supplied CPR v0.92.4 source and documented native architecture, Role, Interface, Cyberdeck, Program, Black ICE, Demon, generator, and hook contracts.
- Added private architecture library, validated versioned JSON, stable IDs, duplication, native CPR import, pointer linking, and editable weighted generation.
- Added branching SVG graph editor with node dragging, pan/zoom/Fit, auto-layout, challenge forms, UUID attachments, and control actions.
- Added explicit animated Jack In, virtual runner position, discovery filtering, read-only observers, broadcasts, rejoin, reset, and Jack Out.
- Added GM-authoritative requests with per-user authenticated encryption, replay/stale-state checks, and private world compendium persistence.
- Added native CPR roll integration, private native chat cards, Program controls, ICE/Demon roll controls, combat context, and manual NET Action budget.
- Added validated door/Tile/Token/light/sound/Macro automation.
- Added original RED and neon themes, scoped success/failure effects, generated tones, reduced motion and client settings.
- Added automated tests, a browser UI harness, Kiroshi Warehouse example, hosting installation guide, and manual acceptance checklist.
