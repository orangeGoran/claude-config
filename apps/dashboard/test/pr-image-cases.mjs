// The allow-rule cases of the PR pictures: [src, repo, expected], with expected null (a link) or the target.
// Both prImageTarget() (pr-images.mjs) and the page twin prImgSrc() (page/js/markdown.js) run over this table:
// pr-images.test.mjs checks the server rule, markdown.test.mjs checks that the page rule gives the same answer.
// Made-up data only: repo acme/web, a made-up asset id.

const ID = '0b6c2f1e-1111-4a2b-9c3d-000000000001';
const R = 'acme/web';
const shot = { kind: 'repo', owner: 'acme', repo: 'web', ref: 'main', segments: ['docs', 'shot.png'] };

export const CASES = [
  // allowed
  ['https://github.com/user-attachments/assets/' + ID, R, { kind: 'attachment', id: ID }],
  ['https://github.com/user-attachments/assets/' + ID, '', { kind: 'attachment', id: ID }],
  ['https://github.com/acme/web/raw/main/docs/shot.png', R, shot],
  ['https://github.com/Acme/Web/blob/main/docs/shot.png?raw=true', R, shot],
  ['https://raw.githubusercontent.com/acme/web/main/docs/shot.png', R, shot],
  ['https://github.com/acme/web/raw/v1.2_x/a.png', R, { kind: 'repo', owner: 'acme', repo: 'web', ref: 'v1.2_x', segments: ['a.png'] }],
  // refused
  ['http://github.com/user-attachments/assets/' + ID, R, null],
  ['https://github.com/user-attachments/assets/' + ID + '?x=1', R, null],
  ['https://github.com/user-attachments/assets/' + ID + '#a', R, null],
  ['https://github.com/user-attachments/assets/' + ID.slice(1), R, null],
  ['https://github.com/other/repo/raw/main/a.png', R, null],
  ['https://github.com/acme/web/raw/main/docs/shot.png', '', null],
  ['https://github.com/acme/web/raw/main/docs/shot.png?raw=false', R, null],
  ['https://raw.githubusercontent.com/acme/web/main/docs/shot.png?raw=true', R, null],
  ['https://github.com/acme/web/tree/main/docs/shot.png', R, null],
  ['https://github.com/acme/web/raw/main/../x.png', R, null],
  ['https://github.com/acme/web/raw/main/%2e%2e/x.png', R, null],
  ['https://github.com/acme/web/raw/main/docs%2Fshot.png', R, null],
  ['https://github.com/acme/web/raw/main/a%3Fb.png', R, null],
  ['https://github.com/acme/web/raw/main/a%23b.png', R, null],
  ['https://github.com/acme/web/raw/main/a%zz.png', R, null],
  ['https://github.com/acme/web/raw/main/a"b.png', R, null],
  ['https://github.com/acme/web/raw/main//a.png', R, null],
  // short paths: refused, never a throw
  ['https://github.com/acme', R, null],
  ['https://github.com/', R, null],
  ['https://raw.githubusercontent.com/acme', R, null],
  ['https://github.com/user-attachments', R, null],
  ['https://github.com\\user-attachments/assets/' + ID, R, null],
  ['https://github.com/acme/web/raw/main/docs\\shot.png', R, null],
  ['https://user:pw@github.com/user-attachments/assets/' + ID, R, null],
  ['https://github.com:444/user-attachments/assets/' + ID, R, null],
  ['https://evil.example/user-attachments/assets/' + ID, R, null],
  ['javascript:alert(1)', R, null],
  ['data:image/png;base64,AA', R, null],
  ['http://localhost:4898/acme-web/x.png', R, null],
  [LONG(2049), R, null],
  [LONG(2048), R, { kind: 'repo', owner: 'acme', repo: 'web', ref: 'main', segments: [LONG(2048).slice(37)] }],
];
/** An own-repo address of exactly `n` characters, allowed apart from its length. */
function LONG(n) {
  const head = 'https://github.com/acme/web/raw/main/';
  return head + 'a'.repeat(n - head.length - 4) + '.png';
}
