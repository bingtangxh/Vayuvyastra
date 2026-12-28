"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const documentFor = require("./helpers/dom");
const js = path.join(__dirname, "../Vayuvyastra/Vayuvyastra.Shared/js");
const dom = documentFor('<body><progress id="app-progress" hidden></progress><div id="results"></div><div id="other"></div></body>');
const tasks = new Map(); let timer = 0;
const context = { document: dom.document, Date,
    setTimeout(callback) { tasks.set(++timer, callback); return timer; },
    clearTimeout(id) { tasks.delete(id); }
};
context.WinJS = { Namespace: { define(name, members) {
    let target = context; name.split(".").forEach(key => { target = target[key] || (target[key] = {}); }); Object.assign(target, members);
} } };
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(js, "uiWork.js"), "utf8"), context);
const work = context.Gipool.UIWork, root = dom.root;
const progress = root.querySelector("#app-progress"), target = root.querySelector("#results");
function step() { const [id, callback] = tasks.entries().next().value; tasks.delete(id); callback(); }
function drain() { let turns = 0; while (tasks.size) { assert(++turns < 1000); step(); } }
function card(value) { const el = dom.document.createElement("article"); el.textContent = value; return el; }
const values = Array.from({ length: 30 }, (_, i) => i);
work.list(root, target, values, card);
assert.equal(target.querySelectorAll("article").length, 0, "first batch must be deferred");
assert.equal(progress.hidden, false);
step(); assert(target.querySelectorAll("article").length <= 3, "bounded batch");
const firstBatch = target.querySelectorAll("article").length;
work.active(root, false);
assert.equal(tasks.size, 0); assert(progress.hidden);
assert.equal(target.querySelectorAll("article").length, firstBatch);
work.active(root, true); drain();
assert.equal(target.querySelectorAll("article").length, 12);
assert(progress.hidden); assert.equal(target.getAttribute("aria-busy"), "false");
target.querySelector(".load-more").fire("click"); drain();
assert.equal(target.querySelectorAll("article").length, 24);
target.querySelector(".load-more").fire("click"); drain();
assert.equal(target.querySelectorAll("article").length, 30);
assert(target.querySelector(".load-more").hidden);
work.list(root, target, values, card);
step();
work.list(root, target, ["new"], card); drain();
assert.equal(target.querySelectorAll("article").length, 1);
assert.equal(target.querySelector("article").textContent, "new", "superseded render must not append stale rows");
const end1 = work.busy(), end2 = work.busy();
end1(); end1(); assert.equal(progress.hidden, false); end2(); assert(progress.hidden);
work.list(root, target, values, card, null, true);
assert.equal(target.querySelector(".load-more"), null);
assert.equal(target.querySelectorAll("article").length, 0);
step(); assert(target.querySelectorAll("article").length <= 3);
work.active(root, false); assert.equal(tasks.size, 0);
work.active(root, true); drain();
assert.equal(target.querySelectorAll("article").length, 30);
assert(progress.hidden);
work.list(root, target, values, card);
work.list(root, root.querySelector("#other"), values, card);
work.dispose(root); drain();
assert(progress.hidden); assert.equal(target.querySelectorAll("article").length, 0);
assert.equal(root._gipoolJobs.length, 0);
const failingRoot = dom.document.createElement("div"), failing = dom.document.createElement("div");
work.list(failingRoot, failing, [1], () => { throw new Error("render failure"); }); drain();
assert(progress.hidden); assert(failing.textContent.includes("列表加载失败"));
console.log("PASS: deferred/bounded batches, pagination, pause/resume, stale-render cancellation, busy reference counting, disposal and failure cleanup");
