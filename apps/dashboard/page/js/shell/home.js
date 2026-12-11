let ctx, closeLog, applyView, renderList, renderDetail, renderBoard;
export function initHome(operations) {
  ctx = operations;
  ({ closeLog, applyView, renderList, renderDetail, renderBoard } = operations);
}
// the empty home screen: no plan open, no drawer
// on the board it closes the plan panel and stays on the board
export function goHome() { closeLog(); ctx.selected = null; applyView(); renderList(); renderDetail(false); renderBoard(); }
