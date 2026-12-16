#!/usr/bin/env node
// The character sheet's onLoad seeds the default skill list for a brand-new
// character. It must never seed over a character whose real skills exist on
// the server, even when the sheet was handed an incomplete copy without them.
//
// Run with: node tests/test-character-skill-seed.js

const fs = require("fs");
const vm = require("vm");
const { createSandbox } = require("./sandbox");
const { assert, section, summary } = require("./test-helpers");

const ctx = createSandbox();
const html = fs.readFileSync(`${__dirname}/../characters-main.html`, "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script, { filename: "characters-main.html" }).runInContext(ctx);

function run({ record, serverRecord }) {
  const writes = [];
  const lookups = [];
  ctx.record = record;
  ctx.api.setValues = (values) => writes.push(values);
  ctx.api.getRecord = (type, id, cb) => {
    lookups.push({ type, id });
    cb(serverRecord);
  };
  vm.runInContext("onLoad()", ctx);
  return { writes, lookups };
}

const realSkills = [{ _id: "g1", name: "Awareness Skills", data: { skills: [] } }];

section("incomplete client copy of a character with skills");
{
  const { writes, lookups } = run({
    record: { _id: "c1", data: {} },
    serverRecord: { _id: "c1", data: { skillGroups1: realSkills, ref: 8 } },
  });
  assert("checks the server copy", lookups.length, 1);
  assert("looks up this character", lookups[0], { type: "characters", id: "c1" });
  assert("does not overwrite the real skills", writes.length, 0);
}

section("character that already has skills on the sheet");
{
  const { writes, lookups } = run({
    record: { _id: "c1", data: { skillGroups2: realSkills } },
    serverRecord: null,
  });
  assert("skips the server lookup", lookups.length, 0);
  assert("writes nothing", writes.length, 0);
}

section("server lookup fails");
{
  const { writes } = run({
    record: { _id: "c1", data: {} },
    serverRecord: undefined,
  });
  assert("writes nothing", writes.length, 0);
}

section("brand-new character with no skills anywhere");
{
  const { writes } = run({
    record: { _id: "c1", data: {} },
    serverRecord: { _id: "c1", data: { ref: 8 } },
  });
  assert("seeds the skill list once", writes.length, 1);
  const groups = writes[0]["data.skillGroups1"] || [];
  assert("writes skillGroups1", groups.length > 0, true);
  const skills = groups.flatMap((g) => g.data.skills);
  const refSkill = skills.find((s) => s.data.stat === "ref" && !s.data.hasSubskills);
  assert("includes a REF skill", refSkill !== undefined, true);
  assert(
    "base reads the stat from the server copy",
    refSkill.data.base,
    refSkill.data.lvl + 8,
  );
}

summary();
