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
