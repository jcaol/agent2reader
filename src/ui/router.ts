import { useEffect, useState } from "react";

export interface Route {
  name: "home" | "page" | "search" | "ask" | "settings" | "tag" | "ghost" | "login" | "map" | "marks" | "insights";
  /** The decoded path segment after the route name. */
  param: string;
  query: URLSearchParams;
}

export function parseRoute(hash: string): Route {
  const [path, queryString = ""] = hash.replace(/^#\/?/, "").split("?");
  const [head, ...rest] = path.split("/");
  let param = "";
  try {
    param = decodeURIComponent(rest.join("/"));
  } catch {
    param = rest.join("/");
  }
  const query = new URLSearchParams(queryString);
  const names: Record<string, Route["name"]> = {
    p: "page", search: "search", ask: "ask", settings: "settings", tag: "tag", ghost: "ghost", login: "login", map: "map", marks: "marks", insights: "insights",
  };
  return { name: names[head] ?? "home", param, query };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export function go(hash: string): void {
  window.location.hash = hash;
}
