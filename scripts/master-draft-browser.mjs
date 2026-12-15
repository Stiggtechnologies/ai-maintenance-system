// Run through test-master-draft.sh --browser only. Two synthetic identities,
// real review UI and service. Replace the Supabase network transport with a
// local Unix socket. No network, auth tokens or customer records are involved.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "vite";
const dir = process.argv[2];
assert.match(dir ?? "", /^\/tmp\/syncai-draft\.[a-zA-Z0-9]+$/);
assert(existsSync(join(dir, "db/postmaster.pid")));
function sql(input, params = {}) {
  const args = [
    "-X",
    "-qAt",
    "-v",
    "ON_ERROR_STOP=1",
    "-h",
    dir,
    "-U",
    "postgres",
    "-d",
    "postgres",
  ];
  for (const [k, v] of Object.entries(params))
    args.push("-v", k + "=" + String(v ?? ""));
  return JSON.parse(execFileSync("psql", args, { input, encoding: "utf8" }));
}
const [author, reviewer, assessment] = sql(
  "select json_build_array(md5('1')::uuid,md5('2')::uuid,md5('5')::uuid);",
);
const workspace = sql(`select json_build_object(
 'assessments',(select json_agg(json_build_object('id',id,'createdBy',created_by,'domainLabel','Synthetic register','createdAt',created_at)) from data_steward_assessments where id=md5('5')::uuid),
 'reviewers',(select json_agg(json_build_object('id',id,'role',role,'name','Fixture user')) from user_profiles where id in (md5('1')::uuid, md5('2')::uuid))); `);
const calls = [];
function transport(actor, name, args) {
  if (name === "get_data_steward_workspace") return { data: workspace };
  assert.equal(name, "review_master_draft");
  assert.deepEqual(Object.keys(args).sort(), [
    "p_action",
    "p_assessment_id",
    "p_note",
    "p_reviewer",
    "p_sha256",
  ]);
  assert.equal(args.p_assessment_id, assessment);
  assert.match(args.p_sha256, /^[0-9a-f]{64}$/);
  const data = sql(
    `begin;
 set local role authenticated;
 set local test.user_id = :'actor';
 select public.review_master_draft(:'p_assessment_id'::uuid,:'p_action',:'p_sha256',nullif(:'p_reviewer','')::uuid,:'p_note');
 commit;`,
    { ...args, actor },
  );
  calls.push([actor, args.p_action, data.error ?? data.status]);
  return { data };
}
const entry = resolve("src/master-draft-fixture.tsx");
const [bundle] = await build({
  configFile: false,
  logLevel: "error",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "local-review-fixtures",
      enforce: "pre",
      resolveId(id) {
        if (id === entry) return id;
        if (id === "./AuthProvider" || id === "../lib/supabase")
          return "\0fixture:" + id;
      },
      load(id) {
        if (id === "\0fixture:./AuthProvider")
          return "export const useAuth=()=>({profile:{id:window.fixtureUser}})";
        if (id === "\0fixture:../lib/supabase")
          return "export const supabase={rpc:(name,args)=>window.fixtureRpc(name,args)}";
        if (id === entry)
          return `import {createRoot} from "react-dom/client";
 import {MasterDataReview} from "./components/MasterDataReview"
 import {MasterDraftHandoff} from "./components/MasterDraftHandoff"
 createRoot(document.getElementById("root")).render(<MasterDataReview handoff={MasterDraftHandoff}/>)`;
      },
    },
  ],
  build: { write: false, lib: { entry, name: "Fixture", formats: ["iife"] } },
});
const file = join(dir, "review.html");
writeFileSync(
  file,
  '<!doctype html><meta charset=utf-8><div id="root"></div><script>' +
    bundle.output
      .find((o) => o.type === "chunk")
      .code.replaceAll("</script", "<\\/script") +
    "</script>",
);
const browser = await chromium.launch(
  existsSync(chromium.executablePath())
    ? { executablePath: chromium.executablePath() }
    : {},
);
const source = {
  name: "accounts.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(
    "site,id,name,parent\nHQ,0001,Site overhead,\nWEST,0001,West overhead,",
  ),
};
const check = "Check assignment and fingerprint";
const button = (p, name) => p.getByRole("button", { name, exact: true });
async function open(actor) {
  const p = await browser.newPage({ offline: true });
  p.setDefaultTimeout(5000);
  await p.addInitScript((id) => {
    window.fixtureUser = id;
  }, actor);
  await p.exposeFunction("fixtureRpc", (name, args) =>
    transport(actor, name, args),
  );
  await p.goto(pathToFileURL(file).href);
  await p.locator("summary").first().click();
  await p.getByLabel("Installation code").fill("TEST-01");
  await p.getByLabel("Choose baseline CSVs").setInputFiles(source);
  await p.getByText("Use mapped files", { exact: true }).click();
  await p.getByText("HQ / accounts / 0001").waitFor();
  return p;
}
async function preflight(p) {
  await p.getByLabel("Check current CSVs").setInputFiles(source);
  await p.getByLabel("Data Steward assessment").selectOption(assessment);
}
try {
  const a = await open(author);
  await button(a, "Review").first().click();
  await a.getByLabel("Proposed value").fill("Plant overhead");
  await a
    .getByLabel("Evidence reference")
    .fill("Synthetic accounting chart 02");
  await button(a, "Stage correction").click();
  await preflight(a);
  await a
    .getByRole("combobox", { name: /Independent reviewer/ })
    .selectOption(reviewer);
  await a
    .getByLabel(/Review note/)
    .fill("Review the mapped account name against revision 02.");
  await button(a, "Assign seven-day review").click();
  await a.getByText(/Draft pending/).waitFor();
  assert.equal(await button(a, "Accept draft").count(), 0);
  const [download] = await Promise.all([
    a.waitForEvent("download"),
    button(a, "Download draft and findings").click(),
  ]);
  const path = await download.path();
  const edited = JSON.parse(readFileSync(path, "utf8"));
  edited.changes[0].value = "Tampered name";
  const b = await open(reviewer);
  await b.getByLabel("Restore corrections").setInputFiles({
    name: "altered.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(edited)),
  });
  const proposal = b.getByRole("table", { name: "Staged field changes" });
  await proposal.getByText("Tampered name", { exact: true }).waitFor();
  await preflight(b);
  await button(b, check).click();
  await b.getByText("draft mismatch").waitFor();
  assert.equal(await button(b, "Accept draft").count(), 0);
  await b.getByLabel("Restore corrections").setInputFiles(path);
  await proposal.getByText("Plant overhead", { exact: true }).waitFor();
  assert.deepEqual(await proposal.getByRole("cell").allTextContents(), [
    "HQ / accounts / 0001Data row 1",
    "name",
    "Site overhead",
    "Plant overhead",
    "Synthetic accounting chart 02",
    "Remove",
  ]);
  await preflight(b);
  await button(b, check).click();
  await b.getByText(/Draft pending/).waitFor();
  await b
    .getByLabel(/Review note/)
    .fill("Reviewed synthetic chart revision 02 and original scope.");
  await button(b, "Accept draft").click();
  await b.getByText(/Draft accepted/).waitFor();
  await button(a, check).click();
  await a.getByText(/Draft accepted/).waitFor();
  await a.getByText(/Reviewed synthetic chart revision/).waitFor();
  assert.deepEqual(calls, [
    [author, "assign", "pending"],
    [reviewer, "check", "draft mismatch"],
    [reviewer, "check", "pending"],
    [reviewer, "accept", "accepted"],
    [author, "check", "accepted"],
  ]);
  assert.equal(
    sql(`select count(*) from data_steward_dispositions d join data_steward_review_assignments a using(assessment_id)
 where d.assessment_id=md5('5')::uuid and a.assigned_by=md5('1')::uuid and d.reviewed_by=md5('2')::uuid
 and d.evidence_reference='sha256:'||a.draft_sha256 and d.disposition='accepted';`),
    1,
  );
  console.log(
    "PASS two isolated browsers, altered draft refused, original decision verified in PostgreSQL and visible to author",
  );
} finally {
  await browser.close();
}
