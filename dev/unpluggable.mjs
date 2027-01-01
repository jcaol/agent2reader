// A line to a local server that a test can cut: a small proxy on a port of its own. The
// browser's offline switch leaves the service worker's own requests alone; a refused
// connection is the same for everyone.
import { createServer, request } from "node:http";

export async function unpluggable(target) {
  const to = new URL(target);
  const open = new Set();
  let hanging = false;
  let failing = 0;
  let failingPaths = /./;
  const make = () => {
    const server = createServer((req, res) => {
      if (hanging) return; // accepted, never answered
      if (failing && failingPaths.test(req.url)) return res.writeHead(failing, { "content-type": "text/html", ...(failing === 302 ? { location: "/" } : {}) }).end("<h1>The proxy's error page</h1>");
      const headers = { ...req.headers, host: to.host };
      // The server checks both against its own address
      if (headers.origin) headers.origin = to.origin;
      const up = request({ host: to.hostname, port: to.port, method: req.method, path: req.url, headers }, (answer) => {
        res.writeHead(answer.statusCode, answer.headers);
        answer.pipe(res);
      });
      up.on("error", () => res.destroy());
      req.pipe(up);
    });
    server.on("connection", (socket) => {
      open.add(socket);
      socket.on("close", () => open.delete(socket));
    });
    return server;
  };
  let server = make();
  const listen = (port) => new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  await listen(0);
  const { port } = server.address();
  const stop = () =>
    new Promise((resolve) => {
      server.close(resolve);
      for (const socket of open) socket.destroy();
    });
  return {
    url: `http://127.0.0.1:${port}`,
    unplug: stop,
    async plug() {
      server = make();
      await listen(port);
    },
    /** Answer with this status, as a proxy does when what is behind it is down (302: to the start page). 0: stop. */
    fail(status, paths = /./) {
      failing = status;
      failingPaths = paths;
    },
    hang() {
      hanging = true;
    },
    close: stop,
  };
}
