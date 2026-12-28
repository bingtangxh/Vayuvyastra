/* Run with: node tests/data.test.js. No external packages required. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const shared = path.join(__dirname, "../Vayuvyastra/Vayuvyastra.Shared");
const source = fs.readFileSync(path.join(shared, "data/gipldata.c"), "utf8");
const context = {};
context.WinJS = {
    Namespace: { define(name, members) {
        let target = context;
        name.split(".").forEach(key => { target = target[key] || (target[key] = {}); });
        Object.assign(target, members);
    } },
    Promise: { wrapError: error => Promise.reject(error) }
};
vm.createContext(context);
function script(name) { vm.runInContext(fs.readFileSync(path.join(shared, "js", name), "utf8"), context); }
script("cDataParser.js");
const parse = context.Gipool.CDataParser.parse;
const data = parse(source);
assert.equal(data.schemaVersion, 1);
assert.equal(data.chars.length, 130); // Includes two excluded entries.
assert.equal(data.pools.length, 119);
assert.equal(data.jokes.length, 61);
assert(data.chars.every(c => typeof c.attrib === "number"));
assert.equal(data.chars.find(c => c.id === -3).attrib, 256);
assert.equal(data.chars.find(c => c.id === 4294967295).attrib, 256);
assert.equal(data.chars.find(c => c.id === 20).attrib, (((1 << 6) | (3 << 2) | 2) << 3) | 3);
assert.equal(data.pools[0].up5[0], 21);
assert.equal(data.pools[0].weapon[0], 0);
assert.equal(data.pools[data.pools.length - 1].up4[0], null);
assert.equal(data.pools[data.pools.length - 1].minor, 3);
assert.equal(data.pools[data.pools.length - 1].half, 2);
assert(data.jokes.some(j => j.a === null));
assert.equal(JSON.parse(JSON.stringify(data)).chars.length, data.chars.length);

// Small independent fixture exercises syntax independently of the bundled file.
const fixture = String.raw`
Label JOKEMAP_START;
const CynoJoke CynoJokes[]={CNJK(L"}" L"// /*", L"\"\\\n\t\u4e2d\U0001F600\101\x42"), CNJK(L")",NULL),};
Label JOKEMAP_END;
Label CHARMAP_START;
CharMapType const CharMap[]={ {364,L"测试","Test",PYRO,MAKE_ROLE_META_P(3,5,1)}, };
Label CHARMAP_END;
Label WISHPOOL_START;
WishPoolType const WishPool[]={{{364},{FSD},{0},7,3,1,2026,08,01,2026,08,31},};
Label WISHPOOL_END;
`;
const small = parse("\uFEFF// comment\n" + fixture + "/* ignored */");
assert.equal(small.jokes[0].q, "}// /*");
assert.equal(small.jokes[0].a, '"\\\n\t中😀AB');
assert.equal(small.jokes[1].q, ")");
assert.equal(small.chars[0].id, 364); // ID is not an array index.
assert.equal(small.pools[0].sm, 8);
assert.equal(small.pools[0].up4[0], null);
for (const half of ["20", "MIXED_POOL_PREVIEW"]) {
    const previewText = fixture.replace("7,3,1,2026,08,01,2026,08,31", "7,3," + half + ",0,0,0,0,0,0");
    const previewData = parse(previewText);
    assert.equal(previewData.pools[0].half, 20);
    assert.equal(previewData.pools[0].sy, 0);
    assert.equal(JSON.parse(JSON.stringify(previewData)).pools[0].half, 20);
}
assert.throws(() => parse(fixture.replace("2026,08,01,2026,08,31", "0,0,0,0,0,0")), /gipldata\.c:/);
const bad = [
    fixture.replace("Label CHARMAP_END;", ""),
    fixture + "Label CHARMAP_START;",
    fixture.replace("CNJK", "UNKNOWN_MACRO"),
    fixture.replace("MAKE_ROLE_META_P(3,5,1)", "MAKE_ROLE_META_P(3,16,1)"),
    fixture.replace("{{364}", "{{999}"),
    fixture.replace("2026,08,31", "2026,02,30"),
    fixture.replace("2026,08,31", "2025,08,31"),
    fixture.replace('PYRO,MAKE_ROLE_META_P(3,5,1)', 'UNKNOWN_ELEMENT,5'),
    fixture.replace('const CharMap[]={', 'const CharMap[]={ {364,L"重复","Duplicate",PYRO,5},'),
    fixture.replace('CNJK(L")",NULL)', 'CNJK(L")",NULL,1)'),
    fixture.replace('CNJK(L")",NULL)', 'CNJK(L")",NULL) garbage'),
    fixture + "/* unclosed",
    fixture.replace('L")"', 'L"\\z"'),
    fixture.replace('{364,L"测试","Test",PYRO,MAKE_ROLE_META_P(3,5,1)}', '{364,L"测试","Test",PYRO}'),
    fixture.replace('L")"', 'L"unterminated'),
    fixture.replace('={{', '={' + '{'.repeat(40))
];
bad.forEach((text, index) => assert.throws(() => parse(text), /gipldata\.c:/, "invalid fixture " + index));

async function testLoader() {
    let reads = 0, text = source, readError = null;
    context.Windows = {
        Foundation: { Uri: function (uri) { this.rawUri = uri; } },
        Storage: {
            StorageFile: { getFileFromApplicationUriAsync(uri) {
                assert.equal(uri.rawUri, "ms-appx:///data/gipldata.c");
                return Promise.resolve({});
            } },
            Streams: { UnicodeEncoding: { utf8: "utf8" } },
            FileIO: { readTextAsync(file, encoding) {
                assert.equal(encoding, "utf8"); reads++;
                return readError ? Promise.reject(readError) : Promise.resolve(text);
            } }
        }
    };
    script("dataStore.js");
    let store = context.Gipool.Data;
    assert.equal(store.loadPackaged(), store.loadPackaged());
    const loaded = await store.loadPackaged();
    assert.equal(reads, 1);
    assert.equal(store.current, loaded);
    assert.equal(store.error, null);
    assert.equal((await store.loadPackaged()).pools.length, data.pools.length);
    assert.equal(reads, 1);

    script("dataStore.js");
    store = context.Gipool.Data;
    text = fixture.replace("Label JOKEMAP_END;", "");
    const previous = { retained: true };
    store.current = previous;
    await assert.rejects(store.loadPackaged(), /missing marker/);
    assert.equal(store.current, previous);
    assert(store.error);
    text = source;
    await store.loadPackaged();
    assert.equal(store.current.chars.length, data.chars.length);
    assert.equal(store.error, null);

    script("dataStore.js");
    store = context.Gipool.Data;
    readError = new Error("simulated file read failure");
    await assert.rejects(store.loadPackaged(), /file read failure/);
    assert.equal(store.current, null);
    readError = null;
    await store.loadPackaged();
    assert.equal(store.error, null);
}
testLoader().then(() => {
    console.log(`PASS: ${data.chars.length} character entries, ${data.pools.length} pools, ${data.jokes.length} jokes`);
    console.log(`PASS: escapes, comments, special IDs, numeric attributes, ${bad.length} invalid inputs; loader concurrency, failure retention and retry`);
}, error => { console.error(error); process.exitCode = 1; });
