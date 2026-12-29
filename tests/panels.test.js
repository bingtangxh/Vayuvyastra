"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const documentFor = require("./helpers/dom");
const shared = path.join(__dirname, "../Vayuvyastra/Vayuvyastra.Shared");
const gipoolCss = fs.readFileSync(path.join(shared, "css/gipool.css"), "utf8");
assert.match(gipoolCss, /\.gipool-panel \.query-controls label\.character-filter\[hidden\]\s*\{\s*display:\s*none\s*;/);
const fixedNow = new Date(2026, 11, 27, 12).getTime();
const context = { Date: class extends Date { static now() { return fixedNow; } } };
const timers = new Map(); let timerId = 0;
context.setTimeout = callback => { timers.set(++timerId, callback); return timerId; };
context.clearTimeout = id => timers.delete(id);
function flush() {
    let turns = 0;
    while (timers.size) {
        if (++turns > 10000) { throw new Error("timer loop"); }
        const [id, callback] = timers.entries().next().value; timers.delete(id); callback();
    }
}
context.WinJS = { Namespace: { define(name, obj) {
    let target = context; name.split(".").forEach(key => { target = target[key] || (target[key] = {}); }); Object.assign(target, obj);
} } };
vm.createContext(context);
function script(name) { vm.runInContext(fs.readFileSync(path.join(shared, "js", name), "utf8"), context); }
script("cDataParser.js"); script("queries.js"); script("uiWork.js"); script("panels.js");
const data = context.Gipool.CDataParser.parse(fs.readFileSync(path.join(shared, "data/gipldata.c"), "utf8"));
context.Gipool.Data = { current: data };
const Q = context.Gipool.Queries;
const model = Q.create(data);
assert.equal(model.chars.length, 128);
assert.equal(model.byId[-3], undefined);
assert.equal(model.byId[4294967295], undefined);
assert.equal(model.findCharacters(" VENTI ", "ANEMO", "", "")[0].id, 21);
assert.deepEqual(Array.from(model.findCharacters("", "", "", ""), c => c.id), [127, 126, 125, 124, 123, 122]);
const filteredCharacters = model.findCharacters("", "ANEMO", "", "");
assert(filteredCharacters.every((c, i) => i === 0 || c.id < filteredCharacters[i - 1].id));
assert.equal(model.findCharacters("温迪", "", "2", "5")[0].id, 21);
assert.equal(model.findCharacters(" VENTI ", "", "", "")[0].id, 21);
assert.equal(model.findCharacters("温迪", "", "", "")[0].id, 21);
assert(model.findCharacters("温", "", "", "").some(c => c.cn.includes("温")));
assert(model.findCharacters("vent", "", "", "").some(c => c.en.toLowerCase().includes("vent")));
assert.equal(model.findCharacters("", "", "2", "").length, 0);
assert.equal(model.findCharacters("温迪", "", "3", "").length, 0);
const enFive = model.findCharacters("", "", "", "5");
assert(enFive.length > 0 && enFive.every(c => c.en.length === 5));
assert(model.findCharacters("", "", "2", "5").every(c => c.cn.length === 2 && c.en.length === 5));
assert.equal(model.findCharacters("温迪", "PYRO", "", "").length, 0);
assert(model.findCharacters("", "ANEMO", "2", "").every(c => c.cn.length === 2 && c.vision === "ANEMO"));
assert.equal(model.pools("7", "", false, fixedNow).length, data.pools.filter(p => p.major === 7).length);
assert(model.pools("6", "", false, fixedNow).every(p => p.major === 6));
assert.deepEqual(Array.from(model.majorVersions), [7, 6, 5, 4, 3, 2, 1]);
assert(model.pools("", "mixed", false, fixedNow).every(p => p.half >= 10));
assert(model.pools("", "", true, fixedNow).every(p => Q.phase(p, fixedNow) === "live"));
const rank = model.rank("5", false, fixedNow);
assert(rank.every(r => r.character.attrib === 5));
assert(rank.every(r => !r.pool || Q.start(r.pool) <= fixedNow));
const days = rank.filter(r => r.days !== null).map(r => r.days);
assert(days.every((value, i) => !i || value <= days[i - 1]));
const reverse = model.rank("4", true, fixedNow).filter(r => r.days !== null);
assert(reverse.every((r, i) => !i || r.days >= reverse[i - 1].days));
const permanentRank = model.rank("perm", false, fixedNow);
assert(permanentRank.length > 0);
assert(permanentRank.every(r => (r.character.attrib & 3) === 3));
const future = { up5: [364], up4: [0], major: 9, minor: 0, half: 1, sy: 2030, sm: 1, sd: 1, ey: 2030, em: 1, ed: 20 };
const past = Object.assign({}, future, { major: 1, sy: 2020, ey: 2020 });
const sparse = Q.create({ chars: [{ id: 364, cn: "测试", en: "Test", vision: "PYRO", attrib: 5 }], pools: [past, future], jokes: [] });
assert.equal(sparse.rank("5", false, fixedNow)[0].pool.major, 1);
assert.equal(sparse.history[364][0].major, 9);
assert.equal(Q.phase(future, Q.start(future)), "live");
assert.equal(Q.phase(future, Q.end(future) + 1), "past");
function datedPool(major, startDay, endDay, up4, half = 1) {
    return { up5: [21], up4, major, minor: 8, half, sy: 2026, sm: 12, sd: startDay, ey: 2026, em: 12, ed: endDay };
}
function currentModel(pools) { return Q.create({ chars: data.chars, pools, jokes: [] }); }
const ended = datedPool(7, 1, 10, [7]);
const active = datedPool(7, 20, 30, [7]);
const mixedActive = datedPool(7, 21, 30, [0], 11);
const announced = datedPool(8, 29, 31, [null]);
let current = currentModel([ended, active, mixedActive, announced]).currentPools(fixedNow);
assert.deepEqual(Array.from(current.pools), [mixedActive, active]);
assert.equal(current.clockMayBeEarly, false);
assert.equal(current.futureCount, 1);
assert.equal(current.publishedFutureCount, 0);
assert.equal(currentModel([ended, datedPool(7, 20, 30, [null])]).currentPools(fixedNow).pools.length, 0);
// At most one published future and four total future pools are allowed.
const preview = [28, 29, 30, 31].map((d, i) => datedPool(8, d, 31, i === 0 ? [7] : [null]));
assert.equal(currentModel([ended, active].concat(preview)).currentPools(fixedNow).clockMayBeEarly, false);
const twoPublished = preview.map((p, i) => Object.assign({}, p, { up4: i < 2 ? [7] : [null] }));
assert.equal(currentModel([ended, active].concat(twoPublished)).currentPools(fixedNow).clockMayBeEarly, true);
const fiveFuture = preview.concat([datedPool(9, 31, 31, [null], 2)]);
assert.equal(currentModel([ended, active].concat(fiveFuture)).currentPools(fixedNow).clockMayBeEarly, true);
assert.equal(currentModel([ended]).currentPools(fixedNow).clockMayBeEarly, false);
// A stopped scan must never inspect an older pool's publication fields.
// Build indexes before adding the getter, since index construction legitimately visits every row.
const stopRow = datedPool(6, 1, 2, [7]);
const stopModel = currentModel([stopRow, ended, active, announced]);
Object.defineProperty(stopRow, "up4", { get() { throw new Error("scan passed first ended pool"); } });
assert.equal(stopModel.currentPools(fixedNow).pools.length, 1);

function panel(number, platform) {
    const file = path.join(shared, `pages/hub/section${number}Page.html`);
    const dom = documentFor(fs.readFileSync(file, "utf8")); context.document = dom.document; dom.document.flush = flush;
    context.Gipool.Panels[["pools", "rank", "characters", "jokes"][number - 1]](dom.root);
    flush();
    return Object.assign(dom, { get: id => dom.root.querySelector("#" + id) });
}
function setRadio(root, name, value) {
    const input = root.querySelectorAll("input").find(item => item.getAttribute("name") === name && item.value === value);
    assert(input, name + ":" + value);
    input.fire("change");
}
const previewPool = { up5: [21], up4: [0], weapon: [0], major: 7, minor: 0, half: 20, sy: 0, sm: 0, sd: 0, ey: 0, em: 0, ed: 0 };
const laterDated = datedPool(9, 31, 31, [7]);
const previewModel = currentModel([active, laterDated, previewPool]);
assert.equal(previewModel.pools("", "", false, fixedNow)[0], previewPool);
assert.equal(previewModel.history[21][0], previewPool);
assert.equal(previewModel.pools("", "char", false, fixedNow).indexOf(previewPool), -1);
assert.equal(previewModel.pools("7", "mixed", false, fixedNow)[0], previewPool);
assert.equal(Q.phase(previewPool, fixedNow), "preview");
assert.equal(previewModel.currentPools(fixedNow).futureCount, 1);
assert.equal(previewModel.currentPools(fixedNow).pools.indexOf(previewPool), -1);
assert.notEqual(previewModel.rank("5", false, fixedNow).find(r => r.character.id === 21).pool, previewPool);
const beforePreview = context.Gipool.Data.current;
context.Gipool.Data.current = { chars: data.chars, pools: [active, previewPool], jokes: [] };
const previewPanel = panel(1);
assert(previewPanel.root.querySelector(".data-card").textContent.includes("期次待定"));
assert(previewPanel.root.querySelector(".data-card").textContent.includes("起止日期待公布"));
previewPanel.root.querySelector(".character-link").fire("click");
assert(previewPanel.root.querySelector(".character-detail").querySelector(".data-card").textContent.includes("期次待定"));
previewPanel.root.querySelector(".character-detail").querySelector("button").fire("click");
context.Gipool.Data.current = beforePreview;
const originalData = context.Gipool.Data.current;
context.Gipool.Data.current = { chars: data.chars, pools: [ended, active].concat(twoPublished), jokes: [] };
let warningPanel = panel(1);
assert.equal(warningPanel.root.querySelector(".clock-warning").hidden, false);
assert(warningPanel.root.querySelector(".clock-warning").textContent.includes("系统时间可能过早"));
warningPanel.get("pool-live").checked = true; warningPanel.get("pool-live").fire("change");
assert.equal(warningPanel.root.querySelectorAll(".data-card").length, 1);
assert(warningPanel.root.querySelector(".data-card").textContent.includes("版本 7."));
context.Gipool.Data.current = originalData;
let p = panel(1);
assert.equal(p.root.querySelector(".clock-warning").hidden, true);
assert.equal(p.get("pool-version").value, "7");
assert.deepEqual(p.get("pool-version").children.map(option => option.textContent), ["7.x", "6.x", "5.x", "4.x", "3.x", "2.x", "1.x"]);
assert.equal(p.root.querySelectorAll(".data-card").length, data.pools.filter(p => p.major === 7).length);
assert.equal(p.get("pool-list").querySelector(".load-more"), null);
assert.equal(p.root.querySelector(".query-controls").querySelector("input").id, "pool-live");
const firstPoolCard = p.root.querySelector(".data-card");
assert(firstPoolCard.querySelector(".up-characters-5"));
assert(firstPoolCard.querySelector(".up-characters-4"));
assert(firstPoolCard.querySelector(".up-characters-4").textContent.includes("四星角色待公布"));
assert(!firstPoolCard.textContent.includes("五星："));
assert(!firstPoolCard.textContent.includes("四星："));
firstPoolCard.querySelector(".character-link").fire("click");
assert(p.root.querySelector(".character-detail").textContent.includes("待公布"));
p.root.querySelector(".character-detail").querySelector("button").fire("click");
p.get("pool-version").value = "6"; p.get("pool-version").fire("change");
assert.equal(p.root.querySelectorAll(".data-card").length, data.pools.filter(p => p.major === 6).length);
assert(p.root.querySelectorAll(".data-card").every(card => card.querySelector("h3").textContent.startsWith("版本 6.")));
assert.equal(p.get("pool-version").disabled, false);
p.get("pool-version").value = "7"; p.get("pool-version").fire("change");
const trigger = p.root.querySelector(".character-link"); trigger.fire("click");
assert(p.get("pool-list").hidden);
assert(p.root.querySelector(".character-detail").textContent.includes("UP 记录"));
p.root.querySelector(".character-detail").querySelector("button").fire("click");
assert.equal(p.get("pool-list").hidden, false);
assert.equal(p.get("pool-version").value, "7");
assert.equal(p.document.activeElement, trigger);
p.get("pool-version").value = "1"; setRadio(p.root, "pool-type", "mixed");
assert(p.get("pool-list").textContent.includes("没有符合条件"));
p.get("pool-live").checked = true; p.get("pool-live").fire("change");
assert.equal(p.get("pool-version").value, "7");
assert(p.root.querySelectorAll(".pool-filter").every(filter => filter.hidden));
assert.equal(p.root.querySelectorAll("input").find(input => input.getAttribute("name") === "pool-type" && input.checked).value, "");
assert.equal(p.root.querySelectorAll(".data-card").length, model.pools("", "", true, fixedNow).length);
assert.equal(p.get("pool-list").querySelector(".load-more"), null);
p.get("pool-live").checked = false; p.get("pool-live").fire("change");
assert(p.root.querySelectorAll(".pool-filter").every(filter => !filter.hidden));
assert.equal(p.get("pool-version").value, "7");
assert.equal(p.root.querySelectorAll(".data-card").length, data.pools.filter(pool => pool.major === 7).length);
p = panel(2);
assert(p.root.querySelectorAll(".data-card").length > 0);
assert.deepEqual(p.root.querySelectorAll(".query-radio-group")[0].querySelectorAll(".radio-option").map(label => label.textContent.trim()), ["限定五星", "四星", "常驻五星"]);
assert.deepEqual(p.root.querySelectorAll(".query-radio-group")[1].querySelectorAll(".radio-option").map(label => label.textContent.trim()), ["等待时间从长到短", "等待时间从短到长"]);
setRadio(p.root, "rank-star", "4");
while (!p.root.querySelector(".load-more").hidden) { p.root.querySelector(".load-more").fire("click"); }
assert(p.get("rank-list").textContent.includes("安柏"));
setRadio(p.root, "rank-star", "perm");
while (!p.root.querySelector(".load-more").hidden) { p.root.querySelector(".load-more").fire("click"); }
assert(p.get("rank-list").textContent.includes("常驻五星"));
assert(!p.root.querySelector(".permanent-characters"));
assert(p.root.querySelectorAll(".data-card").every(card => card.textContent.includes("当前为常驻五星") || card.textContent.includes("正在 UP")));
for (const platform of ["Windows", "WindowsPhone"]) {
    p = panel(3, platform);
    assert.equal(p.root.querySelectorAll(".data-card").length, 6);
    assert.equal(p.get("character-list").querySelector(".load-more"), null);
    assert.equal(p.get("character-element").value, "");
    assert.equal(p.get("character-element").children[0].textContent, "\u8bf7\u9009\u62e9");
    assert(p.get("character-list").textContent.includes("最新的 6 位角色"));
    const filters = p.root.querySelectorAll(".character-filter");
    assert.equal(filters.length, 3);
    assert(filters.every(filter => !filter.hidden));
    p.get("character-cn-length").value = "2"; p.get("character-cn-length").fire("change");
    assert.equal(p.root.querySelectorAll(".data-card").length, 0);
    p.get("character-element").value = "ANEMO"; p.get("character-element").fire("change");
    assert(p.root.querySelectorAll(".data-card").length > 0);
    assert(p.get("character-list").querySelector(".load-more"));
    p.get("character-search").value = "venti"; p.get("character-search").fire("input");
    assert.equal(p.root.querySelectorAll(".data-card").length, 1);
    assert.equal(p.get("character-list").querySelector(".load-more"), null);
    assert(filters.every(filter => filter.hidden));
    assert.equal(p.get("character-element").value, "");
    assert.equal(p.get("character-cn-length").value, "");
    assert.equal(p.get("character-en-length").value, "");
    assert(p.get("character-list").textContent.includes("\u6e29\u8fea"));
    p.get("character-search").value = "vent"; p.get("character-search").fire("input");
    assert(p.root.querySelectorAll(".data-card").length > 0);
    p.get("character-search").value = ""; p.get("character-search").fire("input");
    assert.equal(p.root.querySelectorAll(".data-card").length, 6);
    assert.equal(p.get("character-list").querySelector(".load-more"), null);
    assert(filters.every(filter => !filter.hidden));
    assert.equal(p.get("character-element").value, "");
    assert.equal(p.get("character-cn-length").value, "");
    assert.equal(p.get("character-en-length").value, "");
    p.get("character-element").value = "ANEMO"; p.get("character-element").fire("change");
    assert(p.root.querySelectorAll(".data-card").length > 0);
    p.get("character-element").value = "PYRO"; p.get("character-element").fire("change");
    assert(p.root.querySelectorAll(".data-card").length > 0);
    assert(p.root.querySelectorAll(".data-card").every(card => card.textContent.includes("火")));
    p.get("character-clear").fire("click");
    assert.equal(p.root.querySelectorAll(".data-card").length, 6);
    assert.equal(p.get("character-list").querySelector(".load-more"), null);
    assert(filters.every(filter => !filter.hidden));
    assert.equal(p.root.querySelector("#character-id"), null);
    assert.equal(p.root.querySelector("#character-go"), null);
    assert(p.get("character-clear"));
}

p = panel(4);
const questions = new Set();
for (let i = 0; i < data.jokes.length; i++) {
    questions.add(p.get("joke-question").textContent);
    const currentJoke = data.jokes.find(joke => joke.q === p.get("joke-question").textContent);
    assert.equal(p.get("joke-answer").hidden, currentJoke.a !== null);
    assert.equal(p.get("joke-reveal").disabled, currentJoke.a === null);
    if (currentJoke.a !== null) {
        p.get("joke-reveal").fire("click");
        assert.equal(p.get("joke-answer").hidden, false);
    }
    if (i < data.jokes.length - 1) { p.get("joke-next").fire("click"); }
}
assert.equal(questions.size, data.jokes.length);
const previous = p.get("joke-question").textContent;
p.get("joke-next").fire("click"); assert.notEqual(p.get("joke-question").textContent, previous);
assert.equal(p.get("joke-answer").hidden, data.jokes.find(joke => joke.q === p.get("joke-question").textContent).a !== null);
// Name lookup still supports character IDs that do not match array indexes.
context.Gipool.Data.current = { chars: [{ id: 364, cn: "稀疏 ID", en: "Sparse", vision: "PYRO", attrib: 5 }], pools: [], jokes: [] };
p = panel(3); p.get("character-search").value = "\u7a00\u758f ID"; p.get("character-search").fire("input");
assert.equal(p.root.querySelectorAll(".data-card").length, 1);
p.root.querySelector(".character-link").fire("click");
assert(p.root.querySelector(".character-detail").textContent.includes("Sparse"));
context.Gipool.Data.current = {
    chars: Array.from({ length: 25 }, (_, i) => ({ id: 400 + i, cn: "角色" + i, en: "Test", vision: "PYRO", attrib: 5 })),
    pools: [], jokes: []
};
p = panel(3);
p.get("character-search").value = "Test"; p.get("character-search").fire("input");
assert.equal(p.root.querySelectorAll(".data-card").length, 12);
assert.equal(p.get("character-list").querySelector(".load-more"), null);
p.get("character-clear").fire("click");
p.get("character-en-length").value = "4"; p.get("character-en-length").fire("change");
assert.equal(p.root.querySelectorAll(".data-card").length, 12);
p.get("character-list").querySelector(".load-more").fire("click");
assert.equal(p.root.querySelectorAll(".data-card").length, 24);
assert(p.root.querySelector(".data-card").textContent.includes("ID 424"));
context.Gipool.Data.current = { chars: [], pools: [], jokes: [{ q: "Single", a: null }] };
p = panel(4); p.get("joke-reveal").fire("click");
assert(p.get("joke-answer").textContent.includes("没有单独的答案"));
assert.equal(p.get("joke-answer").hidden, false);
assert.equal(p.get("joke-reveal").disabled, true);
p.get("joke-next").fire("click"); assert.equal(p.get("joke-question").textContent, "Single");
context.Gipool.Data.current = null;
for (let i = 1; i <= 4; i++) { p = panel(i); assert(p.root.textContent.includes("读取失败")); }
const pages = {};
context.WinJS.UI = { Pages: { define(url, members) { pages[url] = members; return function () {}; } } };
for (let i = 1; i <= 4; i++) {
    vm.runInContext(fs.readFileSync(path.join(shared, `pages/hub/section${i}Page.js`), "utf8"), context);
    assert.equal(typeof pages[`/pages/hub/section${i}Page.html`].ready, "function");
}
vm.runInContext(fs.readFileSync(path.join(shared, "pages/hub/hub.js"), "utf8"), context);
async function hardwareBack() {
    context.WinJS.Utilities = { isPhone: true };
    context.Gipool.Data.current = data;
    context.Gipool.Data.loadPackaged = () => Promise.resolve(data);
    const listeners = new Set();
    context.Windows = { Phone: { UI: { Input: { HardwareButtons: {
        addEventListener(type, handler) { assert.equal(type, "backpressed"); listeners.add(handler); },
        removeEventListener(type, handler) { assert.equal(type, "backpressed"); listeners.delete(handler); }
    } } } } };
    const html = fs.readFileSync(path.join(shared, "../Vayuvyastra.WindowsPhone/pages/hub/hub.html"), "utf8");
    const dom = documentFor(html); context.document = dom.document; dom.document.flush = flush;
    const roots = dom.root.querySelectorAll(".sectioncontrol"), hub = dom.root.querySelector(".hub");
    hub.winControl = { selectedIndex: 0 };
    for (let i = 0; i < 3; i++) {
        const file = path.join(shared, `pages/hub/section${i + 1}Page.html`);
        roots[i].appendChild(documentFor(fs.readFileSync(file, "utf8")).root.querySelector(".gipool-panel"));
        context.Gipool.Panels[["pools", "rank", "characters"][i]](roots[i]);
    }
    flush();
    const page = Object.create(pages["/pages/hub/hub.html"]); page.ready(dom.root);
    await Promise.resolve();
    assert.equal(listeners.size, 1);
    function back(handled = false) { const event = { handled }; listeners.forEach(handler => handler(event)); flush(); return event; }
    assert.equal(back().handled, false, "home Back must retain default exit behavior");
    function activate(index) { hub.winControl.selectedIndex = index; hub.fire("selectionchanged"); }
    function open(index) {
        activate(index);
        const panel = roots[index].querySelector(".gipool-panel"); panel.scrollTop = 42;
        if (index === 2) {
            roots[index].querySelector("#character-search").value = "Venti";
            roots[index].querySelector("#character-search").fire("input");
            flush();
        }
        roots[index].querySelector(".character-link").fire("click");
        assert(roots[index].querySelector(".character-detail"));
    }
    for (let i = 0; i < 3; i++) {
        open(i);
        assert.equal(back(true).handled, true);
        assert(roots[i].querySelector(".character-detail"), "already handled events must be ignored");
        assert.equal(back().handled, true, "detail must consume Back");
        assert.equal(roots[i].querySelector(".character-detail"), null);
        assert.equal(roots[i].querySelector(".result-region").hidden, false);
        assert.equal(roots[i].querySelector(".gipool-panel").scrollTop, 42);
        assert.equal(back().handled, false, "second Back at list must fall through");
    }
    open(0); activate(3);
    assert.equal(back().handled, false, "hidden detail must not intercept another Pivot item's Back");
    activate(0); assert.equal(back().handled, true);
    open(0); roots[0].querySelector(".character-detail").querySelector("button").fire("click");
    assert.equal(back().handled, false, "button and physical Back must clear the same state");
    open(0); page.unload(); flush();
    assert.equal(listeners.size, 0, "navigation must detach hardware handler");
    assert.equal(roots[0]._gipoolCloseDetail, null);
    context.WinJS.Utilities.isPhone = false;
    const desktopPage = Object.create(pages["/pages/hub/hub.html"]);
    desktopPage.ready(dom.root); await Promise.resolve();
    assert.equal(listeners.size, 0, "Windows desktop must not subscribe to Phone Back");
    desktopPage.unload();
    delete context.Windows;
    console.log("PASS: physical Back in all three character-detail entry points, default exit at lists, hidden-item isolation, button cleanup and unload");
}
async function lifecycle() {
    context.WinJS.Utilities = { isPhone: true };
    context.Gipool.Data.current = data;
    context.Gipool.Data.loadPackaged = () => Promise.resolve(data);
    const dom = documentFor(fs.readFileSync(path.join(shared, "pages/hub/section1Page.html"), "utf8"));
    context.document = dom.document;
    let initialized = 0;
    context.Gipool.Panels.mount(dom.root, () => { initialized++; });
    await Promise.resolve();
    assert.equal(initialized, 0, "inactive Phone page must remain lazy");
    context.Gipool.UIWork.active(dom.root, true);
    assert.equal(initialized, 1);
    context.Gipool.UIWork.active(dom.root, false); context.Gipool.UIWork.active(dom.root, true);
    assert.equal(initialized, 1, "switching back must reuse the page");
    let resolve;
    context.Gipool.Data.loadPackaged = () => new Promise(done => { resolve = done; });
    const disposed = dom.document.createElement("div");
    disposed.appendChild(dom.root.querySelector(".gipool-panel").cloneNode(true));
    context.Gipool.Panels.mount(disposed, () => { throw new Error("must not initialize unloaded page"); });
    context.Gipool.UIWork.dispose(disposed); resolve(data); await Promise.resolve();
    console.log("PASS: query filters, rank dates and order, future UP exclusion, sparse IDs and phase boundaries");
    console.log("PASS: paged panel renders/events, detail return, both character fragments, ID lookup, jokes and missing-data states (DOM substitute)");
    console.log("PASS: lazy Phone initialization, retained page on return and no initialization after unload");
}
async function refreshData() {
    context.WinJS.Utilities = { isPhone: false };
    const callbacks = new Set();
    context.Gipool.Data = {
        current: data,
        loadPackaged: () => Promise.resolve(context.Gipool.Data.current),
        onChanged(callback) { callbacks.add(callback); return () => callbacks.delete(callback); }
    };
    const dom = documentFor(fs.readFileSync(path.join(shared, "pages/hub/section3Page.html"), "utf8"));
    context.document = dom.document; dom.document.flush = flush;
    context.Gipool.Panels.mount(dom.root, context.Gipool.Panels.characters);
    await Promise.resolve(); flush();
    assert.equal(callbacks.size, 1);
    const search = dom.root.querySelector("#character-search"); search.value = "Venti"; search.fire("input");
    dom.root.querySelector(".character-link").fire("click");
    const next = JSON.parse(JSON.stringify(data)); next.chars.find(c => c.id === 21).cn = "Updated Venti";
    context.Gipool.Data.current = next;
    callbacks.forEach(callback => callback()); flush();
    assert(dom.root.querySelector(".character-detail").textContent.includes("Updated Venti"));
    dom.root.querySelector(".character-detail").querySelector("button").fire("click");
    dom.root.querySelector("#character-search").value = "Updated Venti";
    dom.root.querySelector("#character-search").fire("input");
    assert.equal(dom.root.querySelectorAll(".data-card").length, 1);
    context.Gipool.UIWork.active(dom.root, false);
    context.Gipool.Data.current = data; callbacks.forEach(callback => callback()); flush();
    assert.equal(dom.root.querySelectorAll(".data-card").length, 0);
    context.Gipool.UIWork.active(dom.root, true); flush();
    assert.equal(dom.root.querySelector("#character-search").value, "Updated Venti");
    assert.equal(dom.root.querySelectorAll(".data-card").length, 0);
    dom.root.querySelector("#character-clear").fire("click");
    assert.equal(dom.root.querySelectorAll(".data-card").length, 6);
    context.Gipool.UIWork.dispose(dom.root); assert.equal(callbacks.size, 0);
    console.log("PASS: committed-data refresh, retained character detail ID, clean event rebinding, inactive-page lazy refresh and unsubscribe");
}
async function compactStatus() {
    context.WinJS.Utilities = { isPhone: false };
    let refresh;
    context.Gipool.Data = {
        current: data, updateState: "idle", error: null,
        loadPackaged: () => Promise.resolve(context.Gipool.Data.current),
        onUpdateState(callback) { refresh = callback; return () => {}; }
    };
    const dom = documentFor(fs.readFileSync(path.join(shared, "../Vayuvyastra.Windows/pages/hub/hub.html"), "utf8"));
    context.document = dom.document;
    const page = Object.create(pages["/pages/hub/hub.html"]); page.ready(dom.root); await Promise.resolve();
    const status = dom.root.querySelector(".data-status");
    assert.equal(status.textContent, "更新至：青枰·7.3.2");
    context.Gipool.Data.updateState = "updated"; refresh();
    assert.equal(status.textContent, "更新至：青枰·7.3.2 · 更新成功");
    context.Gipool.Data.updateState = "failed"; context.Gipool.Data.updateError = new Error("下载超时"); refresh();
    assert.equal(status.textContent, "更新至：青枰·7.3.2 · 下载超时");
    const next = JSON.parse(JSON.stringify(data));
    next.pools.unshift(Object.assign({}, next.pools[0], { major: 7, minor: 4, half: 20, sy: 0, sm: 0, sd: 0, ey: 0, em: 0, ed: 0 }));
    context.Gipool.Data.current = next; context.Gipool.Data.updateState = "unchanged"; refresh();
    assert.equal(status.textContent, "更新至：青枰·7.4.20 · 已是最新");
    page.unload();
    console.log("PASS: compact data version, excluded sentinel IDs, update result/direct failure reason and preview version");
}
lifecycle().then(hardwareBack).then(refreshData).then(compactStatus).catch(error => { console.error(error); process.exitCode = 1; });
