/**
 * The files of a KB that are not pages and are served all the same: what the gateway, the
 * Cloudflare Worker and the app agree on. Nothing else is ever sent, whatever a page links to.
 *
 * Not here on purpose: SVG and HTML. Both can hold scripts. They are not shown, and not offered
 * for download either: saved and opened with a double click, they run in the browser.
 */
const IMAGES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"];
const OFFICE = "application/vnd.openxmlformats-officedocument";

/** Extension -> the type it stands for. For a picture the bytes decide which one it is (server/src/files.ts). */
const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  pdf: "application/pdf",
  docx: `${OFFICE}.wordprocessingml.document`,
  xlsx: `${OFFICE}.spreadsheetml.sheet`,
  pptx: `${OFFICE}.presentationml.presentation`,
  epub: "application/epub+zip",
};

/** A larger file is not served. */
export const MAX_FILE_BYTES = 25_000_000;

/** Longer than this it is no file somebody linked to: it is not asked for, and not answered. */
export const MAX_WANTED = 1000;

/** The type a file's name stands for; undefined when such files are not served. */
export function typeOf(name: string): string | undefined {
  const ext = /\.([a-z]{3,4})$/i.exec(name)?.[1].toLowerCase() ?? "";
  return Object.hasOwn(TYPES, ext) ? TYPES[ext] : undefined;
}

export const isImageType = (type: string | undefined): boolean => !!type && IMAGES.includes(type);

/** Whether a response may say it is this: the list is the only place a type comes from. */
export const isServedType = (type: string): boolean => Object.values(TYPES).includes(type);

export const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** For the person who asked, and to be asked about again each time: what they may read can change. */
export const FILE_CACHE = { "cache-control": "private, no-cache", vary: "authorization, cookie" };

/**
 * What goes with every file. The type is ours; the rest is for the case that somebody opens the
 * address itself: no scripts, no origin, in no frame, and nothing but a picture is shown at all.
 */
export function fileHeaders(type: string, name: string): Record<string, string> {
  const saved = encodeURIComponent(name.replace(/[\ud800-\udfff]/g, "_")).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  return {
    "content-type": type,
    "content-disposition": isImageType(type) ? "inline" : `attachment; filename*=UTF-8''${saved}`,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
    "cross-origin-resource-policy": "same-origin",
    ...FILE_CACHE,
  };
}
