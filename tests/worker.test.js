"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { Worker } = require("node:worker_threads");
const js = path.join(__dirname, "../Vayuvyastra/Vayuvyastra.Shared/js");
const source = fs.readFileSync(path.join(js, "../data/gipldata.c"), "utf8");
// Run the actual browser worker scripts on a separate Node worker thread.
const bootstrap = `
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
global.self = global;
global.postMessage = value => parentPort.postMessage(value);
global.importScripts = name => vm.runInThisContext(fs.readFileSync(path.join(workerData, name), 'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(workerData, 'dataWorker.js'), 'utf8'));
parentPort.on('message', data => self.onmessage({data}));
`;
let terminated = 0;
class BrowserWorker {
    constructor(url) {
        assert.equal(url, "/js/dataWorker.js");
        this.worker = new Worker(bootstrap, { eval: true, workerData: js });
        this.worker.on("message", data => this.onmessage({ data }));
        this.worker.on("error", error => this.onerror({ message: error.message, preventDefault() {} }));
    }
    postMessage(text) { this.worker.postMessage(text); }
    terminate() { terminated++; this.worker.terminate(); }
}
const context = { Worker: BrowserWorker, setTimeout, clearTimeout };
context.WinJS = { Promise, Namespace: { define(name, obj) {
    let target = context; name.split(".").forEach(key => { target = target[key] || (target[key] = {}); }); Object.assign(target, obj);
} } };
context.WinJS.Promise.wrapError = error => Promise.reject(error);
let text = source;
context.Windows = { Foundation: { Uri: function () {} }, Storage: {
    StorageFile: { getFileFromApplicationUriAsync: () => Promise.resolve({}) },
    FileIO: { readTextAsync: () => Promise.resolve(text) }, Streams: { UnicodeEncoding: { utf8: 0 } }
} };
vm.createContext(context);
function load() { vm.runInContext(fs.readFileSync(path.join(js, "dataStore.js"), "utf8"), context); return context.Gipool.Data; }
(async function () {
    let store = load();
    const data = await store.loadPackaged();
    assert.equal(data.pools.length, 119); assert.equal(data.chars.length, 130); assert.equal(data.jokes.length, 61);
    assert.equal(terminated, 1);
    store = load(); store.current = data; text = "invalid data";
    await assert.rejects(store.loadPackaged(), /missing marker/);
    assert.equal(store.current, data); assert.equal(terminated, 2);
    text = source; await store.loadPackaged(); assert.equal(store.error, null); assert.equal(terminated, 3);
    context.Worker = class {
        postMessage() { setTimeout(() => this.onerror({ message: "worker failed", preventDefault() {} }), 0); }
        terminate() { terminated++; }
    };
    store = load(); await assert.rejects(store.loadPackaged(), /worker failed/); assert.equal(terminated, 4);
    console.log("PASS: actual worker-thread parsing, parser-error propagation, retry, worker-error handling and termination");
})().catch(error => { console.error(error); process.exitCode = 1; });
