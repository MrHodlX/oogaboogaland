// What every deploy of the island's Worker relies on in its wrangler configs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readJsonc } from "./cloudflare-host.mjs";
import { takeInputs } from "../../scripts/deploy-inputs.mjs";
import { releaseConfigs } from "../../scripts/multiplayer-release.mjs";
import { stagingRequest } from "../../scripts/stage-native-land.mjs";
import { checkDispatch, closedService } from "../../scripts/breakwater-production.mjs";
import { stageHuntTrack } from "../../scripts/distribution-audio.mjs";

test("staging and production move every Durable Object onto new code the moment a deploy lands", () => {
  for (const env of ["staging", "production"]) {
    const config = readJsonc(new URL(`../../wrangler.${env}.jsonc`, import.meta.url));
    // Omitted, Cloudflare defers it up to 5 minutes, and a fix to the room waits for the room to hibernate.
    assert.deepEqual(config.durable_objects.code_update_strategy, { mode: "immediate" }, env);
  }
});

test("rule: every release keeps the silence setting its config gives, on or off", () => {
  const profiles = [{ mode: "roster" }, ...["partitioned", "drain"].map((mode) => ({ mode, siteLimit: 128, capacity: 128, venues: ["casino", "arcade", "studio", "sphere", "hq"] }))];
  const sha = "a".repeat(40);
  for (const env of ["staging", "production"]) {
    const config = () => readJsonc(new URL(`../../wrangler.${env}.jsonc`, import.meta.url));
    // "0" has to pass too: turning it off is the way back from a voice problem.
    assert.match(config().vars.VOICE_DTX ?? "missing", /^[01]$/, env);
    for (const profile of profiles) for (const value of ["0", "1"]) {
      const base = config();
      base.vars.VOICE_DTX = value;
      assert.equal(releaseConfigs(env, { ...profile, sha }, { sha, base }).island.vars.VOICE_DTX, value, `${env} ${profile.mode}`);
    }
  }
});

test("regression: staging keeps the v7 class its pilot made, or Cloudflare refuses every deploy from rock", () => {
  const config = readJsonc(new URL("../../wrangler.staging.jsonc", import.meta.url));
  assert.ok(config.migrations.some(({ tag, new_sqlite_classes: made }) => tag === "v7" && made.includes("SiteRoster")));
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8"), named = /^export (class SiteRoster\b|\{[^}]*\bSiteRoster\b)/m;
  const real = named.test(read("../src/index.js"));
  assert.equal(config.main, real ? "worker/src/index.js" : "worker/src/staging-entry.js");
  if (real) return;
  assert.match(read("../src/staging-entry.js"), named);
  // Bound, the empty class would answer for the Room's own voice refresh (site-voice.js), and other rooms would miss it.
  assert.ok(!config.durable_objects.bindings.some(({ class_name: name }) => name === "SiteRoster"));
});

test("no job with a deploy secret or the App's key builds the site or runs tests", () => {
  const dir = new URL("../../.github/workflows/", import.meta.url);
  let deploys = 0, builds = 0;
  for (const name of readdirSync(dir)) {
    const jobs = readFileSync(new URL(name, dir), "utf8").split("\njobs:\n")[1].split(/^(?=  [\w-]+:$)/m);
    for (const job of jobs.filter((text) => /name: deploy-inputs/.test(text) && text.includes("upload-artifact"))) {
      assert.doesNotMatch(job, /node --test|npm test|secrets\./, `${name}: tests where the deployed files are built`);
      builds++;
    }
    for (const job of jobs.filter((text) => /secrets\.(CLOUDFLARE_API_TOKEN|CHARACTER_APP_PRIVATE_KEY)/.test(text) && !/^    uses:/m.test(text))) {
      assert.doesNotMatch(job, /npm run|npm test|node --test|(build|site|stage|jumbotron-data)\.mjs/, `${name}: ${job.split("\n")[0]}`);
      if (job.includes("CLOUDFLARE_API_TOKEN")) deploys++;
    }
  }
  assert.equal(builds, 4);
  assert.equal(deploys, 5, "both Workers on staging and production plus the standalone Breakwater stop");
});

test("rule: island deployments serialize equipment retention, migrations and the Worker release", () => {
  for (const env of ["staging", "production"]) {
    const workflow = readFileSync(new URL(`../../.github/workflows/cloudflare-${env}.yml`, import.meta.url), "utf8");
    assert.ok(workflow.includes(`group: cloudflare-${env}`));
    const [prepare, deploy] = workflow.split("\n  deploy:\n");
    assert.equal(prepare.split("if: github.ref == 'refs/heads/rock'").length - 1, env === "production" ? 3 : 0);
    if (env === "production") {
      const jobs = prepare.split(/^(?=  [\w-]+:$)/m);
      for (const name of ["preflight", "build", "check"]) {
        const job = jobs.find(text => text.startsWith("  " + name + ":\n"));
        assert.ok(job, "missing " + name);
        assert.match(job, /^    if: github.ref == 'refs\/heads\/rock'$/m);
        if (name !== "preflight") assert.match(job, /^    needs: preflight$/m);
        else {
          assert.match(job, /&reviewed_release[\s\S]+if: inputs\.profile_digest != ''[\s\S]+node scripts\/release-production\.mjs verify/);
          assert.match(deploy, /\*reviewed_release[\s\S]+id: multiplayer/);
          assert.match(job, /node scripts\/multiplayer-release\.mjs production preflight/);
          assert.doesNotMatch(job, /secrets\.|upload-artifact/);
        }
      }
    }
    assert.match(deploy, /needs: \[build, check\]/);
    const config = `--config wrangler.${env}.jsonc`;
    const staging = env === "staging";
    if (staging) {
      assert.match(prepare, /breakwater:[\s\S]*?type: boolean\s+default: false/);
      assert.match(prepare, /shared_breakwater:[^\n]*\n[^\n]*\n +type: boolean\s+default: false/);
      assert.match(prepare, /native_land:[^\n]*\n[^\n]*\n +type: string\s+required: false/);
    } else {
      assert.doesNotMatch(workflow, /native_land|native-land|\.native-|NATIVE_STAGE/i);
      assert.match(prepare, /breakwater:[^\n]*\n[^\n]*\n +type: string\s+required: false\s+permissions:/);
      assert.equal(deploy.split("if: inputs.breakwater != ''").length - 1, 3);
    }
    const pilot = staging ? "steps.native.outputs.config || steps.breakwater.outputs.config || " :
      "steps.breakwater.outputs.config || steps.retained.outputs.config || ";
    let index = -1;
    for (const step of [`equipment-retention.mjs preflight ${env} .`, "id: multiplayer",
      `if: vars.MULTIPLAYER_${env.toUpperCase()}_PROFILE != ''`, 'node scripts/multiplayer-release.mjs "$TARGET" prepare',
      ...(staging ? ["if: inputs.native_land != ''\n        id: native", "NATIVE_LAND: ${{ inputs.native_land }}",
        "OTHER_PILOT: ${{ inputs.breakwater || inputs.multiplayer_tree != '' }}", "node scripts/stage-native-land.mjs",
        'deploy --dry-run --config ".native-$role.json"', "config=.native-island.json",
        "if: inputs.breakwater\n        id: breakwater", 'test "$GITHUB_REF" = refs/heads/rock',
        'test "$GITHUB_ACTOR" = w-s-bitcoin', 'test "$TRIGGER" = "$GITHUB_ACTOR"',
        'test "$BASE_CONFIG" = .multiplayer-island.json', 'test "$(git rev-parse HEAD)" = "$GITHUB_SHA"',
        'if [[ "$SHARED" == true ]]', 'node scripts/stage-breakwater.mjs "$RUNNER_TEMP/breakwater.gz" --staging-shared',
        'node scripts/stage-breakwater.mjs "$RUNNER_TEMP/breakwater.gz"', 'deploy --dry-run --config ".breakwater-$role.json"',
        "config=.breakwater-island.json"] : ["if: inputs.breakwater != ''", "node scripts/breakwater-production.mjs invite",
        "if: inputs.breakwater != ''\n        id: breakwater",
        'MODE: ${{ steps.audience.outputs.mode }}',
        'test "$MODE" = --production-invite || test "$MODE" = --production-shared',
        'node scripts/stage-breakwater.mjs "$RUNNER_TEMP/breakwater.gz" "$MODE"',
        'deploy --dry-run --config ".breakwater-$role.json"', "config=.breakwater-island.json",
        "if: inputs.breakwater == '' && vars.BREAKWATER_PUBLIC_RELEASE != '' && inputs.profile_digest != ''",
        "node scripts/stage-breakwater.mjs - --retain-shared",
        "deploy --dry-run --config .breakwater-island.json", "config=.breakwater-island.json"]),
      `d1 migrations apply DB --remote ${config}`,
      "if: steps.equipment.outputs.enabled == 'true'", `d1 execute DB --remote ${config}`, "SELECT DISTINCT item, version FROM player_equipment",
      `equipment-retention.mjs saved ${env} .`, "EQUIPMENT_RETENTION_RESULT: ${{ steps.equipment_versions.outputs.command-output }}",
      "deploy --config .multiplayer-movement.json", "deploy --config .multiplayer-motion.json",
      (staging ? "if: inputs.breakwater" : "if: inputs.breakwater != ''") + " && steps.breakwater.outcome == 'success'",
      "deploy --config .breakwater-land.json",
      ...(staging ? ["if: inputs.native_land != '' && steps.native.outcome == 'success'", "deploy --config .native-land.json"] : []),
      "command: deploy --config ${{ " + pilot + "steps.multiplayer.outputs.config || 'wrangler." + env + ".jsonc' }}"]) {
      index = deploy.indexOf(step, index + 1);
      assert.ok(index >= 0, `${env} missing or out of order: ${step}`);
    }
  }
});

test("rule: Breakwater can stop alone and only a matching closed installation can precede an owner visit", () => {
  const head = "a".repeat(40);
  const env = { GITHUB_SHA: head, GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_REF: "refs/heads/rock",
    GITHUB_REPOSITORY: "OogaBoogaX/oogaboogaland", GITHUB_ACTOR: "w-s-bitcoin", GITHUB_TRIGGERING_ACTOR: "w-s-bitcoin",
    GITHUB_ACTOR_ID: "12", GITHUB_RUN_ATTEMPT: "1" };
  const close = { ...env, CLOSE_REVISION: head };
  const visit = { ...env, BASE_CONFIG: ".multiplayer-island.json", PROFILE_DIGEST: "", FROM_ROSTER: "false", GITHUB_RUN_ID: "56",
    BREAKWATER: head + "@34", MULTIPLAYER_PROFILE: JSON.stringify({ sha: head, mode: "partitioned" }) };
  const run = { id: 34, path: ".github/workflows/breakwater-close.yml", actor: { id: 12 }, triggering_actor: { id: 12 },
    head_sha: head, head_repository: { full_name: env.GITHUB_REPOSITORY }, head_branch: "rock", run_attempt: 1,
    event: "workflow_dispatch", status: "completed", conclusion: "success",
    created_at: "2026-12-30T13:00:00Z", updated_at: "2026-12-30T13:02:00Z" };
  const current = { id: 56, created_at: "2026-12-30T13:05:00Z" };
  const evidence = () => ({ run, current, previous: { created_at: "2026-12-30T12:00:00Z" } });
  checkDispatch(close, head);
  assert.equal(checkDispatch(visit, head, evidence), "--production-invite");
  const shared = { ...visit, BREAKWATER: "shared@" + visit.BREAKWATER };
  assert.equal(checkDispatch(shared, head, evidence), "--production-shared");
  assert.throws(() => checkDispatch({ ...shared, BREAKWATER: "shared@" + head + "@35" }, head, evidence));
  assert.throws(() => checkDispatch({ ...shared, BREAKWATER: "share@" + visit.BREAKWATER }, head, evidence));
  assert.throws(() => checkDispatch({ ...shared, PROFILE_DIGEST: "routine" }, head, evidence));
  assert.throws(() => checkDispatch(visit, head, () => ({ run, current, previous: current })));
  assert.throws(() => checkDispatch(visit, head, () => ({ run, current: { ...current, created_at: run.created_at } })));
  for (const key of Object.keys(close)) assert.throws(() => checkDispatch({ ...close, [key]: "other" }, head));
  for (const key of Object.keys(visit)) assert.throws(() => checkDispatch({ ...visit, [key]: "other" }, head, evidence));
  for (const key of Object.keys(run))
    assert.throws(() => checkDispatch(visit, head, () => ({ ...evidence(), run: { ...run, [key]: null } })));
  for (const profile of [{ sha: head, mode: "drain" }, { sha: head, mode: "partitioned", drainVenues: ["hq"] },
    { sha: "b".repeat(40), mode: "partitioned" }])
    assert.throws(() => checkDispatch({ ...visit, MULTIPLAYER_PROFILE: JSON.stringify(profile) }, head, evidence));
  const service = closedService(readJsonc(new URL("../../wrangler.production.jsonc", import.meta.url)));
  assert.equal(service.name, "breakwater-production");
  assert.equal(service.vars.OPEN, "0");
  assert.equal(service.vars.UNTIL, "0");
  assert.equal(service.durable_objects.code_update_strategy.mode, "immediate");
  assert.equal(service.durable_objects.bindings[0].class_name, "BreakwaterRoom");
  for (const key of ["assets", "services", "d1_databases"]) assert.ok(!(key in service));
  const workflow = readFileSync(new URL("../../" + run.path, import.meta.url), "utf8");
  assert.match(workflow, /group: cloudflare-production/);
  assert.doesNotMatch(workflow, /d1 |multiplayer|stage-breakwater|--production-invite|curl /);
  assert.match(workflow, /node scripts\/breakwater-production.mjs close[\s\S]+deploy --dry-run --config \.breakwater-stop.json[\s\S]+CLOUDFLARE_API_TOKEN[\s\S]+deploy --config \.breakwater-stop.json/);
});

test("rule: a closed native check requires one freshly dispatched staging revision", () => {
  const head = "a".repeat(40);
  const env = { GITHUB_SHA: head, GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_REF: "refs/heads/rock",
    GITHUB_REPOSITORY: "OogaBoogaX/oogaboogaland", GITHUB_ACTOR: "w-s-bitcoin", GITHUB_TRIGGERING_ACTOR: "w-s-bitcoin",
    GITHUB_RUN_ATTEMPT: "1", BASE_CONFIG: ".multiplayer-island.json", OTHER_PILOT: "false", NATIVE_LAND: "dsb@" + head };
  for (const land of ["dsb", "valhodl"])
    assert.equal(stagingRequest({ ...env, NATIVE_LAND: land + "@" + head }, head), land);
  for (const key of Object.keys(env))
    assert.throws(() => stagingRequest({ ...env, [key]: "other" }, head), /Dispatch one closed land/);
  for (const input of ["", "dsb@" + "b".repeat(40), "dsb,valhodl@" + head, "other@" + head])
    assert.throws(() => stagingRequest({ ...env, NATIVE_LAND: input }, head), /Dispatch one closed land/);
  assert.throws(() => stagingRequest(env, "b".repeat(40)), /Dispatch one closed land/);
});

test("a deploy takes the built files and data, and no code", () => {
  const dir = mkdtempSync(join(tmpdir(), "ooga-deploy-")), from = join(dir, "from"), to = join(dir, "to");
  const put = (base, path, text) => { mkdirSync(dirname(join(base, path)), { recursive: true }); writeFileSync(join(base, path), text); };
  const snapshot = (data, before = "") => `// Generated\n(() => {\n  ${before}const BL = window.BL;\n  BL.jumbotronData = ${data};\n})();\n`;
  const SNAPSHOT = "src/js/jumbotron-data.js", INDEX = "worker/src/index.js";
  try {
    for (const name of ["index.html", "_headers", "js/app.js"]) put(from, `_site/${name}`, name);
    for (const name of ["characters", "tess-facts"]) put(from, `worker/src/${name}.gen.json`, '[{"a": 1}]');
    put(from, SNAPSHOT, snapshot('{"n":2}'));
    put(from, INDEX, "stolen");
    put(to, INDEX, "reviewed");
    put(to, SNAPSHOT, snapshot('{"n":1}'));
    put(to, "worker/src/characters.gen.json", "[]");
    takeInputs(from, "_site", to);
    const read = (path) => readFileSync(join(to, path), "utf8");
    assert.equal(read(INDEX), "reviewed");
    assert.equal(read("_site/js/app.js"), "js/app.js");
    assert.equal(read("worker/src/characters.gen.json"), '[{"a":1}]');
    assert.equal(read(SNAPSHOT), snapshot('{"n":2}'));
    for (const bad of [snapshot('{"n":3}', "steal(); "), snapshot('{"n":3};steal()'), snapshot('{"n":3}') + "steal();\n"]) {
      put(from, SNAPSHOT, bad);
      assert.throws(() => takeInputs(from, "_site", to));
      assert.equal(read(SNAPSHOT), snapshot('{"n":2}'), "code in the snapshot");
    }
    put(from, SNAPSHOT, snapshot("{}"));
    put(from, "worker/src/characters.gen.json", "steal()");
    assert.throws(() => takeInputs(from, "_site", to), "data that is not JSON");
    assert.throws(() => takeInputs(from, "worker", to), /Unknown static files/);
    assert.ok(!existsSync(join(to, "untracked")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the build reads a hunt track as text, and never runs it", () => {
  const out = mkdtempSync(join(tmpdir(), "ooga-track-")), mp3 = Buffer.from("ID3 a recording"), line = (key) => `  (BL.ghostMusic = BL.ghostMusic || {}).${key} = "${mp3.toString("base64")}";`;
  try {
    const path = stageHuntTrack("halloween-track-colt", [`throw new Error("ran");\n${line("colt")}\n`], out);
    assert.deepEqual(readFileSync(join(out, path)), mp3);
    for (const bad of [line("other"), `${line("colt")}\n${line("colt")}`, "window.BL.ghostMusic = {};"])
      assert.throws(() => stageHuntTrack("halloween-track-colt", [bad], out), /Invalid hunt recording/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
