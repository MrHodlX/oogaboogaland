// A stop must work without a builder download, an island release or a usable multiplayer profile.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { readJsonc } from "../worker/test/cloudflare-host.mjs";
import { production } from "../worker/src/land/release.js";

const repository = "OogaBoogaX/oogaboogaland";
const closePath = ".github/workflows/breakwater-close.yml";

// Share the Worker identity and room migration with the open version. Without
// admission the Worker needs neither the assets nor access to island sessions.
export function closedService(island, target = production) {
  const class_name = "BreakwaterRoom";
  return {
    name: "breakwater-" + target.environment, main: "worker/src/land/index.js", compatibility_date: island.compatibility_date,
    account_id: island.account_id, workers_dev: true, preview_urls: false, observability: { enabled: false },
    vars: { ENVIRONMENT: target.environment, OPEN: "0", RELEASE: target.release, UNTIL: "0" },
    durable_objects: { bindings: [{ name: "ROOM", class_name }], code_update_strategy: { mode: "immediate" } },
    migrations: [{ tag: "v1", new_sqlite_classes: [class_name] }]
  };
}

export function checkDispatch(env, head, latestClose) {
  assert(env.GITHUB_REPOSITORY === repository && env.GITHUB_REF === "refs/heads/rock" &&
    env.GITHUB_EVENT_NAME === "workflow_dispatch" && env.GITHUB_RUN_ATTEMPT === "1" &&
    env.GITHUB_ACTOR === "w-s-bitcoin" && env.GITHUB_TRIGGERING_ACTOR === env.GITHUB_ACTOR &&
    /^[1-9]\d+$/.test(env.GITHUB_ACTOR_ID) && /^[a-f0-9]{40}$/.test(head) && env.GITHUB_SHA === head,
    "Expected a fresh owner dispatch from official rock");
  if (!latestClose) {
    assert.equal(env.CLOSE_REVISION, head, "Confirm the revision for the closed service");
    return;
  }
  const match = /^(?:shared@)?([a-f0-9]{40})@([1-9]\d{0,15})$/.exec(env.BREAKWATER);
  assert(match && match[1] === head && env.PROFILE_DIGEST === "" && env.FROM_ROSTER === "false" &&
    env.BASE_CONFIG === ".multiplayer-island.json", "Expected a dedicated manual Breakwater release");
  const profile = JSON.parse(env.MULTIPLAYER_PROFILE);
  assert(profile.sha === head && profile.mode === "partitioned" && !profile.drainVenues?.length,
    "Expected the approved production profile without a drain");
  const { run, current, previous } = latestClose();
  assert(run && String(run.id) === match[2] && run.path === closePath && run.head_sha === head &&
    run.head_repository?.full_name === repository && run.head_branch === "rock" &&
    run.event === "workflow_dispatch" && run.run_attempt === 1 && run.status === "completed" &&
    run.conclusion === "success" && String(run.actor?.id) === env.GITHUB_ACTOR_ID &&
    run.triggering_actor?.id === run.actor.id, "Expected the latest successful closed installation at this revision");
  // A fresh dispatch must not reuse the receipt from an earlier invitation.
  assert(String(current?.id) === env.GITHUB_RUN_ID && run.updated_at <= current.created_at &&
    (!previous || previous.created_at < run.created_at), "Close Breakwater again before a new production release");
  return env.BREAKWATER.startsWith("shared@") ? "--production-shared" : "--production-invite";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  assert(mode === "close" || mode === "invite");
  const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const latestClose = () => {
    const recent = (name, count) => {
      const path = "repos/" + repository + "/actions/workflows/" + name + "/runs?branch=rock&event=workflow_dispatch&per_page=" + count;
      return JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", timeout: 30000 })).workflow_runs;
    };
    const [run] = recent("breakwater-close.yml", 1);
    const [current, previous] = recent("cloudflare-production.yml", 2);
    return { run, current, previous };
  };
  const choice = checkDispatch(process.env, head, mode === "invite" ? latestClose : null);
  if (choice) writeFileSync(process.env.GITHUB_OUTPUT, "mode=" + choice + "\n", { flag: "a" });
  if (mode === "close") {
    const base = readJsonc(new URL("../wrangler.production.jsonc", import.meta.url));
    writeFileSync(".breakwater-stop.json", JSON.stringify(closedService(base), null, 2) + "\n", { flag: "wx" });
  }
}
