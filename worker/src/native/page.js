// The public label can only refuse an incompatible page. It never determines
// the player or chooses a Worker. The operator pairs it with the private pin.
import { lands } from "./gateway.js";

const pages = new Map(Object.entries(lands).map(([land, spec]) => [spec.name, { land, key: spec.key }]));
const digest = /^[a-f0-9]{64}$/;

// Only a valid change of release can be fixed by reloading. Bad requests
// and inconsistent private settings still stop before the game is woken.
export function gamePageStatus(env, name, url) {
  const spec = pages.get(name);
  if (!spec) return "current";
  const versions = url.searchParams.getAll("gameVersion");
  if (versions.length > 1 || (versions.length === 1 && !digest.test(versions[0]))) return "invalid";
  const page = env[spec.key + "_PAGE"];
  if (page === undefined) return versions.length ? "stale" : "current";
  const release = env[spec.key + "_RELEASE"];
  if (typeof release !== "string" || !digest.test(release) || typeof page !== "string") return "invalid";
  const prefix = spec.land + ":" + release + ":";
  const version = page.slice(prefix.length);
  if (!page.startsWith(prefix) || !digest.test(version)) return "invalid";
  return version === versions[0] ? "current" : "stale";
}
