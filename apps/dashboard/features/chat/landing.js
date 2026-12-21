// A finished answer block waits in the live area of the chat until the page's own list holds it. The server drops a
// block from its landing list as soon as the transcript has it, and a state or delta event can bring that shorter list
// before the page has loaded the new history. A block that left the live area too early made the log shorter for a
// moment: the browser moved the scroll place up to the new end (the owner's question), and the answer came back below.

/**
 * Gives the answer blocks that the live area shows: the blocks kept from earlier events and the blocks of the newest
 * event, each once, in id order, without the blocks that the page's list already holds (id <= `landed`).
 * Each block is { id, text }.
 */
function liveBlocks(kept, incoming, landed) {
  const byId = new Map();
  for (const l of [...(kept || []), ...(incoming || [])]) if (l && l.id > (landed || 0)) byId.set(l.id, l);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export { liveBlocks };
