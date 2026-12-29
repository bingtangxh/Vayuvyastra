"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), assert = require("node:assert/strict");
const shared = path.join(__dirname, "../Vayuvyastra/Vayuvyastra.Shared");
const source = fs.readFileSync(path.join(shared, "data/gipldata.c"), "utf8");
const revised = source.replace('L"温迪"', 'L"温迪更新"');
function environment(initialCache) {
    const files = new Map(); if (initialCache !== undefined) { files.set("gipldata-cache.c", initialCache); }
    const fault = { write: false, rename: false, response: source, status: 200, network: false, timeout: false, packaged: false };
    const counts = { downloads: 0, renames: 0, reads: 0 };
    let namespace = {};
    class PromiseMock extends Promise { static as(value) { return PromiseMock.resolve(value); } static wrapError(error) { return PromiseMock.reject(error); } }
    const context = { setTimeout, clearTimeout, WinJS: { Promise: PromiseMock, Namespace: { define(name, obj) {
        let target = context; name.split(".").forEach(key => { target = target[key] || (target[key] = {}); }); Object.assign(target, obj);
    } } } };
    function file(name) { return { name, renameAsync(destination) {
        if (fault.rename) { return PromiseMock.reject(new Error("rename failure")); }
        assert(files.has(name)); files.set(destination, files.get(name)); files.delete(name); counts.renames++;
        return PromiseMock.resolve();
    } }; }
    const folder = {
        getFileAsync(name) { return files.has(name) ? PromiseMock.resolve(file(name)) : PromiseMock.reject(new Error("missing cache")); },
        createFileAsync(name) { files.set(name, ""); return PromiseMock.resolve(file(name)); }
    };
    context.Windows = { Foundation: { Uri: function (uri) { this.uri = uri; } }, Storage: {
        ApplicationData: { current: { localFolder: folder } },
        CreationCollisionOption: { replaceExisting: 1 }, NameCollisionOption: { replaceExisting: 1 },
        Streams: { UnicodeEncoding: { utf8: 0 } },
        StorageFile: { getFileFromApplicationUriAsync() { return fault.packaged ? PromiseMock.reject(new Error("package missing")) : PromiseMock.resolve({ packaged: true }); } },
        FileIO: {
            readTextAsync(f) { counts.reads++; return PromiseMock.resolve(f.packaged ? source : files.get(f.name)); },
            writeTextAsync(f, text) { if (fault.write) { return PromiseMock.reject(new Error("write failure")); } files.set(f.name, text); return PromiseMock.resolve(); }
        }
    } };
    context.XMLHttpRequest = class {
        open(method, url, async) { assert.equal(method, "GET"); assert.equal(url, "https://raw.githubusercontent.com/bingtangxh/gipool/main/gipldata.c"); assert.equal(async, true); }
        setRequestHeader() {}
        send() {
            counts.downloads++;
            setTimeout(() => {
                if (fault.network) { this.onerror(); return; }
                if (fault.timeout) { this.ontimeout(); return; }
                this.status = fault.status; this.responseText = fault.response; this.onload();
            }, 0);
        }
    };
    vm.createContext(context);
    for (const name of ["cDataParser.js", "dataStore.js", "dataUpdater.js"]) { vm.runInContext(fs.readFileSync(path.join(shared, "js", name), "utf8"), context); }
    return { context, files, fault, counts, store: context.Gipool.Data, updater: context.Gipool.Updater };
}
(async function () {
    let env = environment();
    let old = await env.store.loadPackaged(); assert.equal(env.store.source, "packaged");
    let changes = 0, states = [];
    const unsubscribe = env.store.onChanged(() => { changes++; });
    env.store.onUpdateState(s => { states.push(s.updateState); });
    env.fault.response = revised;
    const first = env.updater.check(); assert.equal(first, env.updater.check());
    assert.equal((await first).updated, true);
    assert.equal(env.counts.downloads, 1); assert.equal(env.counts.renames, 1);
    assert.equal(env.files.get("gipldata-cache.c"), revised); assert.equal(env.files.has("gipldata-cache.tmp"), false);
    assert.equal(changes, 1); assert.equal(env.store.source, "online");
    assert.equal(env.store.current.chars.find(c => c.id === 21).cn, "温迪更新");
    assert.equal(await env.store.loadPackaged(), env.store.current, "future reads return committed data");
    assert.deepEqual(states, ["checking", "updated"]);
    await env.updater.check(); assert.equal(env.store.updateState, "unchanged"); assert.equal(changes, 1);
    old = env.store.current;
    for (const scenario of ["invalid", "http", "network", "timeout", "write", "rename"]) {
        Object.assign(env.fault, { response: source, status: 200, network: false, timeout: false, write: false, rename: false });
        if (scenario === "invalid") { env.fault.response = "<html>not C</html>"; }
        else if (scenario === "http") { env.fault.status = 404; }
        else { env.fault[scenario] = true; }
        const result = await env.updater.check();
        assert(result.error, scenario); assert.equal(env.store.updateState, "failed");
        assert.equal(env.store.current, old); assert.equal(env.files.get("gipldata-cache.c"), revised);
        assert.equal(changes, 1);
    }
    unsubscribe();
    const restart = environment(env.files.get("gipldata-cache.c"));
    const cached = await restart.store.loadPackaged();
    assert.equal(restart.store.source, "cache"); assert.equal(cached.chars.find(c => c.id === 21).cn, "温迪更新");
    assert.equal(restart.counts.downloads, 0);
    const bad = environment("truncated cache"); await bad.store.loadPackaged(); assert.equal(bad.store.source, "packaged");
    const recovery = environment(); recovery.fault.packaged = true;
    assert.equal((await recovery.updater.check()).updated, true); assert(recovery.store.current);
    env = environment(); await env.store.loadPackaged(); await env.updater.start();
    env.updater.start(); assert.equal(env.counts.downloads, 1);
    console.log("PASS: cache-first restart, invalid-cache fallback, download/parse/commit, concurrent checks, unchanged data, offline/HTTP/timeout/invalid/write/rename failure retention, startup recovery and single startup check");
})().catch(error => { console.error(error); process.exitCode = 1; });
