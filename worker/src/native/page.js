// The public label can only refuse an incompatible page. It never determines
// the player or chooses a Worker. The operator pairs it with the private pin.
import { lands } from "./gateway.js";

const pages = new Map(Object.entries(lands).map(([land, spec]) => [spec.name, { land, key: spec.key }]));
const digest = /^[a-f0-9]{64}$/;

export function gamePageMatches(env, name, url) {
  const spec = pages.get(name);
  if (!spec) return true;
  const page = env[spec.key + "_PAGE"];
  if (page === undefined) return !url.searchParams.has("gameVersion");
  const release = env[spec.key + "_RELEASE"], versions = url.searchParams.getAll("gameVersion");
  return typeof release === "string" && digest.test(release) && versions.length === 1 &&
    digest.test(versions[0]) && page === spec.land + ":" + release + ":" + versions[0];
}
