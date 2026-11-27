# NET runs stay in the window, and art dresses the window

**Status:** accepted. Supersedes [0001](0001-the-graph-is-the-master-copy.md).

NET runs happen in the module's own windows: the architecture editor and the Live NETRUN window. There are no NET scenes. Building a Foundry scene from an architecture, a runner token on it, drag moves and taking players to the scene and back were built and then removed, by decision after the live checks (2026-11-28). The window is already where the run's actions, the inspector and taking items are.

The GM's art dresses the window instead. Images from the tile art folder fill node cards, matched to a node type by file-name prefix, and a background chosen per architecture shows behind the map. The rules are pure (`scripts/services/art-rules.js`); the art service lists the folders and stores picks.

## Consequences

- The architecture's graph is still the only copy of the NET. A node's random image pick (`artPick`) and the GM's choice (`artChoice`) are stored on its node, and the background choice on the architecture, so every client shows the same art and a pick is never reshuffled. The GM's client makes a node's pick the first time it draws that node with art (in the editor), or at run start if it still has none.
- A run's copy of the architecture carries each node's resolved image. A player's view carries it only for nodes they have discovered, so an undiscovered node never leaks its image path.
- Art paths come from the GM's folders as Foundry's file browser lists them. Script and data URLs are dropped when saving.
