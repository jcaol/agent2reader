/**
 * On every response of a server with its own sign-in: the app then asks for a name and password,
 * not for a token. The second is the same under the app's earlier name, kb-reader. During an
 * update an app from before it (a cached one, a tab left open) asks a newer server, and a newer
 * app one from before it. So servers send both, and the app takes either.
 */
export const LOGIN_HEADERS = ["x-agent2reader-login", "x-kb-reader-login"];
