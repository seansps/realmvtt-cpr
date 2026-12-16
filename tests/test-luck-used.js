#!/usr/bin/env node
// Luck queued on a character (data.nextRoll) shows up as a "Luck Used" row in
// the roll prompt. It is spent (data.nextRoll reset to 0) only when the player
// leaves that row ticked. An unticked row adds nothing, so the Luck stays.
//
// Run with: node tests/test-luck-used.js

const fs = require("fs");
const vm = require("vm");
const { createSandbox } = require("./sandbox");
const { assert, section, summary } = require("./test-helpers");

const ctx = createSandbox();
const rollhandlersDir = `${__dirname}/../rollhandlers`;

const luckRow = (active) => ({
  name: "Luck Used",
  value: 3,
  active,
  modifierType: "skillBonus",
  field: "all",
  valueType: "number",
  isPenalty: false,
  isEffect: false,
});

// Every api call is a no-op except setValues, which is recorded.
function stubApi(writes) {
  return new Proxy(
    {},
    {
      get: (_t, name) =>
        name === "setValues" ? (values) => writes.push(values) : () => undefined,
    },
  );
}

// Runs a roll handler the way the platform does: common.js is already loaded
// in the context, and the handler sees `data`, `record` and `api`.
function runHandler(file, modifiers) {
  const writes = [];
  ctx.api = stubApi(writes);
  ctx.record = { _id: "c1", recordType: "characters", data: { nextRoll: 3 } };
  ctx.data = {
    roll: {
      dice: [{ type: 10, value: 5 }],
      total: 5,
      metadata: {
        rollName: "Perception",
        recordId: "c1",
        recordType: "characters",
        dv: 13,
        modifiers,
      },
    },
  };
  const code = fs.readFileSync(`${rollhandlersDir}/${file}`, "utf8");
  new vm.Script(`(function () {\n${code}\n})();`, { filename: file }).runInContext(
    ctx,
  );
  return writes.some((w) => w["data.nextRoll"] === 0);
}

section("wasLuckUsed");
{
  const wasLuckUsed = (mods) => vm.runInContext("wasLuckUsed", ctx)(mods);
  assert("ticked Luck row counts", wasLuckUsed([luckRow(true)]), true);
  assert("unticked Luck row does not count", wasLuckUsed([luckRow(false)]), false);
  assert(
    "Luck row with no active flag does not count",
    wasLuckUsed([{ name: "Luck Used", value: 3 }]),
    false,
  );
  assert("no Luck row", wasLuckUsed([{ name: "Aimed", active: true }]), false);
  assert("no modifiers at all", wasLuckUsed(undefined), false);
}

for (const file of ["skill.js", "attack.js", "initiative.js", "facedown.js"]) {
  section(file);
  assert("Luck ticked: spends it", runHandler(file, [luckRow(true)]), true);
  assert("Luck unticked: keeps it", runHandler(file, [luckRow(false)]), false);
  assert("no Luck row: keeps it", runHandler(file, []), false);
}

process.exit(summary() > 0 ? 1 : 0);
