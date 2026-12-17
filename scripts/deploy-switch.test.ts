// deploy.yml's first step decides whether a run may deploy at all. It is run here as written in
// the workflow (its `run:` script, with the env GitHub would give it), so the workflow file
// itself is what's tested: a run from any ref but master deploys nothing (a manual dispatch from
// a branch would otherwise put that branch's templates in production), and a scheduled run
// deploys only with AUTO_DEPLOY=true.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const temps: string[] = [];
afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

interface Step {
  id?: string;
  run?: string;
}
const workflow = Bun.YAML.parse(
  readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8"),
) as { jobs: { check: { steps: Step[] } } };
const step = workflow.jobs.check.steps.find((s) => s.id === "switch");

/** Runs the switch step's script; returns its outputs and job summary. */
function runSwitch(env: { EVENT: string; REF: string; AUTO_DEPLOY: string }) {
  const dir = mkdtempSync(join(tmpdir(), "o0-switch-"));
  temps.push(dir);
  const output = join(dir, "output");
  const summary = join(dir, "summary");
  writeFileSync(output, "");
  writeFileSync(summary, "");
  const run = Bun.spawnSync(["bash", "-e", "-c", step?.run ?? "exit 99"], {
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
