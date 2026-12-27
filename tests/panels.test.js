"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const documentFor = require("./helpers/dom");
const shared = path.join(__dirname, "../Vayuvyastra/Vayuvyastra.Shared");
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
assert.equal(model.findCharacters("", "", "", "").length, 0);
assert.equal(model.findCharacters("温迪", "", "2", "5")[0].id, 21);
assert.equal(model.findCharacters(" VENTI ", "", "", "")[0].id, 21);
assert.equal(model.findCharacters("温迪", "", "", "")[0].id, 21);
assert.equal(model.findCharacters("温", "", "", "").length, 0);
assert.equal(model.findCharacters("vent", "", "", "").length, 0);
assert.equal(model.findCharacters("", "", "2", "").length, 0);
assert.equal(model.findCharacters("", "", "", "", "0")[0].id, 0);
assert.equal(model.findCharacters("", "", "", "", "99999").length, 0);
assert.equal(model.findCharacters("", "", "", "", "-3").length, 0);
assert.equal(model.findCharacters("", "", "", "", "21.5").length, 0);
assert.equal(model.findCharacters("温迪", "", "3", "").length, 0);
const enFive = model.findCharacters("", "", "", "5");
assert(enFive.length > 0 && enFive.every(c => c.en.length === 5));
assert(model.findCharacters("", "", "2", "5").every(c => c.cn.length === 2 && c.en.length === 5));
assert.equal(model.findCharacters("", "PYRO", "", "", "21").length, 0);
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
const future = { up5: [364], up4: [0], major: 9, minor: 0, half: 1, sy: 2030, sm: 1, sd: 1, ey: 2030, em: 1, ed: 20 };
const past = Object.assign({}, future, { major: 1, sy: 2020, ey: 2020 });
const sparse = Q.create({ chars: [{ id: 364, cn: "测试", en: "Test", vision: "PYRO", attrib: 5 }], pools: [past, future], jokes: [] });
assert.equal(sparse.rank("5", false, fixedNow)[0].pool.major, 1);
assert.equal(sparse.history[364][0].major, 9);
assert.equal(Q.phase(future, Q.start(future)), "live");
assert.equal(Q.phase(future, Q.end(future) + 1), "past");

function panel(number, platform = "Windows") {
    const file = number === 3 ? path.join(shared, `../Vayuvyastra.${platform}/pages/hub/section3Page.html`) : path.join(shared, `pages/hub/section${number}Page.html`);
    const dom = documentFor(fs.readFileSync(file, "utf8")); context.document = dom.document; dom.document.flush = flush;
    context.Gipool.Panels[["pools", "rank", "characters", "jokes"][number - 1]](dom.root);
    flush();
    return Object.assign(dom, { get: id => dom.root.querySelector("#" + id) });
}
let p = panel(1);
assert.equal(p.get("pool-version").value, "7");
assert.deepEqual(p.get("pool-version").children.map(option => option.textContent), ["7.x", "6.x", "5.x", "4.x", "3.x", "2.x", "1.x"]);
assert.equal(p.root.querySelectorAll(".data-card").length, Math.min(12, data.pools.filter(p => p.major === 7).length));
p.get("pool-version").value = "6"; p.get("pool-version").fire("change");
while (!p.root.querySelector(".load-more").hidden) { p.root.querySelector(".load-more").fire("click"); }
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
p.get("pool-version").value = "1"; p.get("pool-type").value = "mixed"; p.get("pool-type").fire("change");
assert(p.get("pool-list").textContent.includes("没有符合条件"));
p = panel(2);
assert(p.root.querySelectorAll(".data-card").length > 0);
assert(p.get("rank-list").textContent.includes("常驻五星"));
p.get("rank-star").value = "4"; p.get("rank-star").fire("change");
while (!p.root.querySelector(".load-more").hidden) { p.root.querySelector(".load-more").fire("click"); }
assert(p.get("rank-list").textContent.includes("安柏"));
for (const platform of ["Windows", "WindowsPhone"]) {
    p = panel(3, platform);
    assert.equal(p.root.querySelectorAll(".data-card").length, 0);
    assert.equal(p.get("character-element").value, "");
    assert.equal(p.get("character-element").children[0].textContent, "请选择");
    assert(p.get("character-list").textContent.includes("请选择元素"));
    p.get("character-cn-length").value = "2"; p.get("character-cn-length").fire("change");
    assert.equal(p.root.querySelectorAll(".data-card").length, 0);
    p.get("character-cn-length").value = ""; p.get("character-cn-length").fire("change");
    p.get("character-search").value = "venti"; p.get("character-search").fire("input");
    assert.equal(p.root.querySelectorAll(".data-card").length, 1);
    p.get("character-search").value = "vent"; p.get("character-search").fire("input");
    assert.equal(p.root.querySelectorAll(".data-card").length, 0);
    p.get("character-en-length").value = "5"; p.get("character-en-length").fire("change");
    assert.equal(p.root.querySelectorAll(".data-card").length, 1);
    p.get("character-search").value = ""; p.get("character-search").fire("input");
    assert(p.root.querySelectorAll(".data-card").length > 0);
    p.get("character-en-length").value = ""; p.get("character-en-length").fire("change");
    assert.equal(p.root.querySelectorAll(".data-card").length, 0);
    p.get("character-search").value = "venti"; p.get("character-search").fire("input");
    p.get("character-element").value = "ANEMO"; p.get("character-element").fire("change");
    assert.equal(p.root.querySelectorAll(".data-card").length, 1);
    assert(p.get("character-list").textContent.includes("温迪"));
    p.get("character-element").value = "PYRO"; p.get("character-element").fire("change");
    assert(p.get("character-list").textContent.includes("没有符合条件"));
    p.get("character-clear").fire("click");
    assert.equal(p.root.querySelectorAll(".data-card").length, 0);
    assert.equal(p.get("character-element").value, "");
    p.get("character-element").value = "ANEMO"; p.get("character-element").fire("change");
    assert(p.root.querySelectorAll(".data-card").length > 0);
    p.get("character-element").value = ""; p.get("character-element").fire("change");
    assert.equal(p.root.querySelectorAll(".data-card").length, 0);
    p.get("character-id").value = "99999"; p.get("character-go").fire("click");
    assert(p.root.textContent.includes("请输入有效的角色 ID"));
    p.get("character-id").value = "0"; p.get("character-id").fire("input");
    assert.equal(p.root.querySelectorAll(".data-card").length, 1);
    assert(p.get("character-list").textContent.includes("Aether"));
    p.get("character-id").value = ""; p.get("character-id").fire("input");
    assert.equal(p.root.querySelectorAll(".data-card").length, 0);
    p.get("character-id").value = "0"; p.get("character-id").fire("keydown", { key: "Enter" });
    assert(p.root.querySelector(".character-detail").textContent.includes("Aether"));
}
p = panel(4);
const questions = new Set();
for (let i = 0; i < data.jokes.length; i++) {
    questions.add(p.get("joke-question").textContent);
    assert(p.get("joke-answer").hidden);
    p.get("joke-reveal").fire("click"); assert.equal(p.get("joke-answer").hidden, false);
    if (i < data.jokes.length - 1) { p.get("joke-next").fire("click"); }
}
assert.equal(questions.size, data.jokes.length);
const previous = p.get("joke-question").textContent;
p.get("joke-next").fire("click"); assert.notEqual(p.get("joke-question").textContent, previous);
assert(p.get("joke-answer").hidden);
// Lookup uses IDs even when they are much larger than the character count.
context.Gipool.Data.current = { chars: [{ id: 364, cn: "稀疏 ID", en: "Sparse", vision: "PYRO", attrib: 5 }], pools: [], jokes: [] };
p = panel(3); p.get("character-id").value = "364"; p.get("character-go").fire("click");
assert(p.root.querySelector(".character-detail").textContent.includes("Sparse"));
context.Gipool.Data.current = { chars: [], pools: [], jokes: [{ q: "Single", a: null }] };
p = panel(4); p.get("joke-reveal").fire("click");
assert(p.get("joke-answer").textContent.includes("没有单独的答案"));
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
        const file = i === 2 ? path.join(shared, "../Vayuvyastra.WindowsPhone/pages/hub/section3Page.html") : path.join(shared, `pages/hub/section${i + 1}Page.html`);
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
            roots[index].querySelector("#character-id").value = "21";
            roots[index].querySelector("#character-go").fire("click");
        } else { roots[index].querySelector(".character-link").fire("click"); }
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
    context.Gipool.Panels.mount(disposed, () => { throw new Error("must not initialize unloaded page"); });
    context.Gipool.UIWork.dispose(disposed); resolve(data); await Promise.resolve();
    console.log("PASS: query filters, rank dates and order, future UP exclusion, sparse IDs and phase boundaries");
    console.log("PASS: paged panel renders/events, detail return, both character fragments, ID lookup, jokes and missing-data states (DOM substitute)");
    console.log("PASS: lazy Phone initialization, retained page on return and no initialization after unload");
}
lifecycle().then(hardwareBack).catch(error => { console.error(error); process.exitCode = 1; });
