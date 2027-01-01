// The Workers runtime only accepts handlers as exports of the entry module, so the logic
// (and everything the tests import) lives in app.ts.
export { default } from "./app";
