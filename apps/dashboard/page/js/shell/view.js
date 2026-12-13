/** The plan view: one object per pane. Its writers (renderDetail, renderPrTab, drawFilesView, …) draw into `root` and find
 *  their parts with `$(name)` (`data-v="name"`), never by a fixed id, so two panes can show two views on one page.
 *  `prDraw` is what the PR tab was last drawn from, `sig` the detailSig() of the item drawn last; `mono` holds the Monaco
 *  diff editor of the view and `files` the width state of its Files changed view. `id(name)` is a page-unique id for the
 *  few parts that need one (a datalist, a label target, aria-describedby). */
let views = 0;
export function viewBind(root) {
  const uid = ++views;
  return { root, uid, id: (n) => n + '-v' + uid, $: (n) => root.querySelector('[data-v="' + n + '"]'), prDraw: null, sig: '', mono: {}, files: {} };
}
/** Marks the view `v` as Files changed in review layout (`on`) or not. Its pane gets the class `review`; the page gets
 *  it too while `v` is the focused view (`v.focus` is not false), so the plan list hides only for the focused pane. */
export function setReview(v, on) {
  const set = (cl) => { if (cl && cl.toggle) cl.toggle('review', !!on); else if (cl) cl[on ? 'add' : 'remove']?.('review'); };
  set(v.root?.closest?.('.pane')?.classList);
  if (v.focus !== false) set(document.body.classList);
}
