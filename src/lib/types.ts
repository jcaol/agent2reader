/** One page as the gateway's catalogue describes it (the gateway API, v1: server/src/http.ts). */
export interface CatalogPage {
  path: string;
  title: string;
  date: string;
  tags: string[];
  kind: string;
  trust: string;
  source: string;
  original_link: string;
  etag: string;
  size: number;
  modified: string | null;
  /** Positions in `Catalog.pages` of the pages this one links to. */
  links: number[];
  /** `[[wikilinks]]` with no page yet. */
  ghosts: string[];
}

export interface Catalog {
  api: number;
  kb: string;
  version: string;
  generated_at: string;
  /** Not there for agent2kb KBs, and in catalogues from before layouts were named in them. */
  layout?: string;
  pages: CatalogPage[];
  /** Link text -> position in `pages`. Ghost links are absent. */
  targets: Record<string, number>;
}

/** What rendering a page of any layout but agent2kb needs to know of its KB. */
export interface NoteOptions {
  layout: string;
  /** The page a path in the KB names (`guide/intro.md`, `guide/`). */
  file: (path: string) => CatalogPage | undefined;
}

/** A gateway the app reads from. One gateway serves one KB. */
export interface Connection {
  id: string;
  label: string;
  /** Gateway base URL, e.g. "https://kb.example.org". Empty = the origin serving this app. */
  url: string;
  token: string;
  kb: string;
  /** Signed in through the hosting site's own login (a cookie), not a gateway token. */
  session?: boolean;
}

export interface KbInfo {
  name: string;
  /** False when the server has not read this KB completely, or cannot now; most other fields are missing then. */
  available?: boolean;
  /** Files the server has yet to read (Cloudflare-only site). */
  indexing?: number;
  language: string;
  privacy_mode: boolean;
  search: "keyword";
  version: string;
  counts: Record<string, number>;
  updated: string | null;
  /** The gateway accepts answers saved into this KB (agent2reader gateway with save_answers on). */
  can_save?: boolean;
  /** Pictures and other files that its pages name can be fetched. Not there from a gateway that cannot serve them. */
  attachments?: boolean;
  /** The server's last attempt to read this KB's storage failed (Cloudflare-only site): why, short. */
  problem?: string;
  /** When the server last read the storage successfully. */
  checked_at?: string | null;
}

export interface SearchHit {
  path: string;
  title: string;
  score: number;
  snippet: string;
}

export interface PagePayload {
  path: string;
  etag: string;
  content: string;
}
