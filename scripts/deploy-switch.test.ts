// deploy.yml's first step decides whether a run may deploy at all. It is run here as written in
// the workflow (its `run:` script, with the env GitHub would give it), so the workflow file
// itself is what's tested: a run from any ref but master deploys nothing (a manual dispatch from
// a branch would otherwise put that branch's templates in production), and a scheduled run
// deploys only with AUTO_DEPLOY=true.
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";

import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Fixture builds and resolve-version runs spawn git, curl and Hugo: on a loaded machine they can
// take longer than bun's default 5 seconds (bunfig.toml's [test] timeout isn't read by bun 1.4).
setDefaultTimeout(30_000);

const root = join(import.meta.dir, "..");
const temps: string[] = [];
afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

interface Step {
  id?: string;
  name?: string;
  if?: string;
  run?: string;
}
const workflow = Bun.YAML.parse(
  readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8"),
) as {
  jobs: {
    check: { steps: Step[]; outputs: Record<string, string> };
    deploy: { if?: string; needs?: string };
  };
};
const step = workflow.jobs.check.steps.find((s) => s.id === "switch");

/** Runs the switch step's script; returns its outputs and job summary. */
function runSwitch(env: { EVENT: string; REF: string; AUTO_DEPLOY: string }) {
  const dir = mkdtempSync(join(tmpdir(), "o0-switch-"));
  temps.push(dir);
  const output = join(dir, "output");
  const summary = join(dir, "summary");
  writeFileSync(output, "");
  writeFileSync(summary, "");
  // as GitHub runs a `run:` step: bash --noprofile --norc -eo pipefail
  const script = step?.run ?? "exit 99";
  const shell = ["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c"];
  const run = Bun.spawnSync([...shell, script], {
    env: {
      PATH: process.env.PATH,
      ...env,
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: summary,
    },
  });
  return {
    code: run.exitCode,
    log: run.stdout.toString() + run.stderr.toString(),
    output: readFileSync(output, "utf8"),
    summary: readFileSync(summary, "utf8"),
  };
}

describe("deploy.yml's switch step", () => {
  test("exists, with GitHub's ref and event in its env", () => {
    expect(step?.run).toBeString();
    const env = (step as { env?: Record<string, string> } | undefined)?.env;
    // a GitHub expression, `${{ … }}`, as the workflow spells it
    const expr = (inner: string) => ["$", "{{ ", inner, " }}"].join("");
    expect(env).toMatchObject({
      EVENT: expr("github.event_name"),
      REF: expr("github.ref"),
      AUTO_DEPLOY: expr("vars.AUTO_DEPLOY"),
    });
  });

  test("the switch gates everything after it: every later check step, and the deploy job", () => {
    const steps = workflow.jobs.check.steps;
    const after = steps.slice(steps.indexOf(step as Step) + 1);
    expect(after.length).toBeGreaterThan(0);
    for (const later of after)
      expect([later.name, later.if]).toEqual([
        later.name,
        "steps.switch.outputs.on == 'true'",
      ]);
    expect(workflow.jobs.deploy.needs).toBe("check");
    expect(workflow.jobs.deploy.if).toBe(
      "needs.check.outputs.deploy == 'true'",
    );
    expect(workflow.jobs.check.outputs.deploy).toBe(
      ["$", "{{ steps.decide.outputs.deploy }}"].join(""),
    );
  });

  test("a push to master or a dispatch on master may deploy, whatever AUTO_DEPLOY is", () => {
    for (const EVENT of ["push", "workflow_dispatch"])
      for (const AUTO_DEPLOY of ["", "true"]) {
        const { code, output } = runSwitch({
          EVENT,
          REF: "refs/heads/master",
          AUTO_DEPLOY,
        });
        expect(code).toBe(0);
        expect(output).toBe("on=true\n");
      }
  });

  test("a run from any other ref deploys nothing, with a notice and a summary", () => {
    for (const REF of [
      "refs/heads/feat/hugo-worker",
      "refs/heads/main",
      "refs/tags/v2.0.0",
      "refs/heads/master-old",
    ]) {
      const { code, output, summary, log } = runSwitch({
        EVENT: "workflow_dispatch",
        REF,
        AUTO_DEPLOY: "true",
      });
      expect(code).toBe(0);
      expect(output).toBe("on=false\n");
      expect(summary).toContain("only from master");
      expect(log).toContain("::notice::");
    }
  });

  test("a scheduled run deploys only when AUTO_DEPLOY is true", () => {
    const base = { EVENT: "schedule", REF: "refs/heads/master" };
    expect(runSwitch({ ...base, AUTO_DEPLOY: "true" }).output).toBe(
      "on=true\n",
    );
    for (const AUTO_DEPLOY of ["", "false", "1", "TRUE"]) {
      const { output, summary } = runSwitch({ ...base, AUTO_DEPLOY });
      expect(output).toBe("on=false\n");
      expect(summary).toContain("auto-deploy is off");
    }
  });
});

describe("the Cloudflare token", () => {
  // The token lives only in the `cloudflare-production` environment, whose deployment branches are
  // limited to master: a job outside it can't read the token, whatever its workflow file says.
  // Every workflow file is scanned, for any way of reading the secret. READS_TOKEN is matched
  // against JSON.stringify'd YAML, where a " in secrets["…"] is escaped as \".
  const READS_TOKEN = /secrets\s*(\.\s*|\[\s*\\?['"])CLOUDFLARE_API_TOKEN/;
  const dir = join(root, ".github/workflows");
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));

  test("is read only by jobs in the cloudflare-production environment, never at workflow level", () => {
    const users: string[] = [];
    for (const file of files) {
      const parsed = Bun.YAML.parse(readFileSync(join(dir, file), "utf8")) as {
        env?: unknown;
        jobs: Record<string, { environment?: unknown }>;
      };
      // a workflow-level env would hand the token to every job
      expect([
        file,
        READS_TOKEN.test(JSON.stringify(parsed.env ?? {})),
      ]).toEqual([file, false]);
      for (const [name, job] of Object.entries(parsed.jobs)) {
        if (!READS_TOKEN.test(JSON.stringify(job))) continue;
        users.push(`${file}:${name}`);
        expect([`${file}:${name}`, job.environment]).toEqual([
          `${file}:${name}`,
          "cloudflare-production",
        ]);
      }
    }
    expect(users.sort()).toEqual(["deploy.yml:deploy", "preview.yml:preview"]);
  });

  test("the pattern catches every spelling of the secret", () => {
    // `${{ … }}`, as a workflow spells an expression
    const expr = (inner: string) => ["$", "{{ ", inner, " }}"].join("");
    for (const inner of [
      "secrets.CLOUDFLARE_API_TOKEN",
      "secrets['CLOUDFLARE_API_TOKEN']",
      'secrets["CLOUDFLARE_API_TOKEN"]',
    ])
      for (const text of [expr(inner), JSON.stringify({ T: expr(inner) })])
        expect(READS_TOKEN.test(text)).toBe(true);
    expect(READS_TOKEN.test(expr("vars.CLOUDFLARE_ACCOUNT_ID"))).toBe(false);
  });
});

describe("analytics in the workflows", () => {
  // Only production pages load analytics: deploy.yml's build step is the one place either is set.
  // Every workflow file is scanned (parsed, so comments don't count) for both names, anywhere:
  // a workflow-level or job-level env, another step's env, or a `run:` line setting one inline.
  const dir = join(root, ".github/workflows");
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
  const expr = (inner: string) => ["$", "{{ ", inner, " }}"].join("");
  const NAMES = ["HUGO_CF_BEACON_TOKEN", "CF_BEACON_TOKEN", "HUGO_ANALYTICS"];

  test("are set only on deploy.yml's build from the tag", () => {
    const places: string[] = [];
    for (const file of files) {
      const parsed = Bun.YAML.parse(readFileSync(join(dir, file), "utf8")) as {
        env?: unknown;
        jobs: Record<
          string,
          { env?: unknown; steps?: (Step & { env?: Record<string, string> })[] }
        >;
      };
      const mentions = (value: unknown) =>
        NAMES.some((n) => JSON.stringify(value ?? {}).includes(n));
      if (mentions(parsed.env)) places.push(`${file}:env`);
      for (const [name, job] of Object.entries(parsed.jobs)) {
        const { steps, ...rest } = job;
        if (mentions(rest)) places.push(`${file}:${name}`);
        for (const s of steps ?? [])
          if (mentions(s)) places.push(`${file}:${name}:${s.name ?? s.id}`);
      }
    }
    expect(places).toEqual(["deploy.yml:deploy:Build from the tag"]);
  });

  test("the build from the tag sets both, from the secret and literally", () => {
    const parsed = Bun.YAML.parse(
      readFileSync(join(dir, "deploy.yml"), "utf8"),
    ) as {
      jobs: { deploy: { steps: (Step & { env?: Record<string, string> })[] } };
    };
    const build = parsed.jobs.deploy.steps.find(
      (s) => s.name === "Build from the tag",
    );
    expect(build?.env).toEqual({
      HUGO_ANALYTICS: "true",
      HUGO_CF_BEACON_TOKEN: expr("secrets.CF_BEACON_TOKEN"),
    });
  });
});
