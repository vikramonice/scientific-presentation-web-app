// What every file store offers:
//   list()                       -> [{path, kind: 'text'|'image', w?, h?}]
//   readFile(path)               -> File or Blob, full size
//   readText(path)               -> {text, stamp}
//   writeText(path, text, stamp) -> new stamp; throws Conflict when the file changed since `stamp`
//   writeBlob(path, blob), exists(path), changed(path, stamp) -> true when someone else saved it
//   readLight(path)              -> optional small copy of an image
export class Conflict extends Error { constructor(path) { super(`${path} was changed somewhere else`); this.path = path; } }

export const TEXT = /\.(md|bib|ya?ml)$/i;
export const IMAGE = /\.(png|jpe?g|webp|gif|svg)$/i;
export const kindOf = (p) => (TEXT.test(p) ? 'text' : IMAGE.test(p) ? 'image' : null);
export const skipDir = (n) => n.startsWith('.') || ['node_modules', '__pycache__', 'venv'].includes(n);

export function conflictName(path, now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const at = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}${p(now.getMinutes())}`;
  return path.replace(/(\.[^.]+)?$/, ` (my copy ${at})$1`);
}
