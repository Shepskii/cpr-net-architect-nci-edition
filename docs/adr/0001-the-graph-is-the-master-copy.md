# The graph is the master copy; the NET scene is built from it

**Status:** superseded by [0002](0002-net-runs-stay-in-the-window.md). NET scenes were removed; this record is kept for history.

An architecture's node graph, edited in the architecture editor, is the only master copy of its NET. A NET scene is built from the graph when the GM asks (Build, then Rebuild), through a pure scene plan, and nothing on the scene is ever read back into the graph. A hand-moved tile or drawing can't disagree with the architecture: the next Rebuild puts it back.

## Consequences

- Rebuild replaces only what the build made (tiles, drawings and lines flagged with a node or edge id) and the scene's size and background. The GM's own scene settings (grid, lighting, ownership, name, folder) and anything else they put on the scene are kept.
- Syncing scene edits back into the graph is out of scope. The editor is where the layout changes.
- The scene points at its architecture with a flag holding the architecture id, so Rebuild and live runs find it. Anything the scene needs to keep across rebuilds, such as a node's art pick, is stored on the graph, not the scene.
