(function () {
    "use strict";

    // This reads the data-file grammar, never executes C or JavaScript from it.
    var constants = { UINT_MAX: 4294967295, FSD: 4294967295, ROLE_TYPE_EXCLUDED: 256, MIXED_POOL_PREVIEW: 20 };
    var visions = ["VISION_OTHER", "PYRO", "HYDRO", "ANEMO", "ELECTRO", "DENDRO", "CRYO", "GEO"];

    function fail(message) { throw new Error("gipldata.c: " + message); }

    function tokenize(text) {
        var tokens = [], i = 0;
        while (i < text.length) {
            var rest = text.slice(i), match, value, closed, ch;
            if (/\s|\uFEFF/.test(text.charAt(i))) { i++; continue; }
            if (rest.slice(0, 2) === "//") {
                while (i < text.length && text.charAt(i) !== "\n") { i++; }
                continue;
            }
            if (rest.slice(0, 2) === "/*") {
                var end = text.indexOf("*/", i + 2);
                if (end < 0) { fail("unterminated comment"); }
                i = end + 2;
                continue;
            }
            if (rest.charAt(0) === '"' || rest.slice(0, 2) === 'L"') {
                i += rest.charAt(0) === "L" ? 2 : 1;
                value = ""; closed = false;
                while (i < text.length) {
                    ch = text.charAt(i++);
                    if (ch === '"') { closed = true; break; }
                    if (ch === "\n" || ch === "\r") { fail("newline in string"); }
                    if (ch !== "\\") { value += ch; continue; }
                    ch = text.charAt(i++);
                    var escapes = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", '"': '"', "'": "'", "?": "?" };
                    if (Object.prototype.hasOwnProperty.call(escapes, ch)) { value += escapes[ch]; }
                    else if (ch === "\n") { /* C line continuation */ }
                    else if (ch === "\r" && text.charAt(i) === "\n") { i++; }
                    else {
                        var pattern = ch === "u" ? /^[0-9a-fA-F]{4}/ : ch === "U" ? /^[0-9a-fA-F]{8}/ : ch === "x" ? /^[0-9a-fA-F]+/ : null;
                        match = pattern ? pattern.exec(text.slice(i)) : /^[0-7]{1,3}/.exec(ch + text.slice(i));
                        if (!match) { fail("unsupported string escape \\" + ch); }
                        i += match[0].length - (pattern ? 0 : 1);
                        var code = parseInt(match[0], pattern ? 16 : 8);
                        if (code > 1114111 || (code >= 55296 && code <= 57343)) { fail("invalid character escape"); }
                        value += code <= 65535 ? String.fromCharCode(code) : String.fromCharCode(55296 + ((code - 65536) >> 10), 56320 + ((code - 65536) & 1023));
                    }
                }
                if (!closed) { fail("unterminated string"); }
                tokens.push({ type: "string", value: value });
                continue;
            }
            match = /^(?:0[xX][0-9a-fA-F]+|\d+)[uUlL]*/.exec(rest);
            if (match) {
                value = match[0].replace(/[uUlL]+$/, "");
                // Dates in the upstream table use leading-zero decimal notation.
                tokens.push({ type: "number", value: parseInt(value, /^0x/i.test(value) ? 16 : 10) });
                i += match[0].length;
                continue;
            }
            match = /^[A-Za-z_]\w*/.exec(rest);
            if (match) { tokens.push({ type: "word", value: match[0] }); i += match[0].length; continue; }
            tokens.push({ type: "symbol", value: text.charAt(i++) });
        }
        return tokens;
    }

    function readTable(tokens, marker, declaration) {
        function boundary(name) {
            var found = -1;
            tokens.forEach(function (token, i) {
                if (token.value === "Label" && token.type === "word" && tokens[i + 1] && tokens[i + 1].type === "word" && tokens[i + 1].value === name && tokens[i + 2] && tokens[i + 2].value === ";") {
                    if (found >= 0) { fail("duplicate marker " + name); }
                    found = i;
                }
            });
            if (found < 0) { fail("missing marker " + name); }
            return found;
        }
        var start = boundary(marker + "_START"), end = boundary(marker + "_END"), cursor = start + 3;
        if (end <= start) { fail("invalid marker order " + marker); }
        function expect(value) {
            if (!tokens[cursor] || tokens[cursor].value !== value || tokens[cursor].type === "string") { fail("expected " + value + " in " + marker); }
            cursor++;
        }
        function isClose(close) {
            return tokens[cursor] && tokens[cursor].type === "symbol" && tokens[cursor].value === close;
        }
        function sequence(close, depth) {
            var result = [];
            if (isClose(close)) { cursor++; return result; }
            while (cursor < end) {
                result.push(readValue(depth + 1));
                if (isClose(close)) { cursor++; return result; }
                expect(",");
                if (isClose(close)) { cursor++; return result; }
            }
            fail("unfinished list in " + marker);
        }
        function readValue(depth) {
            if (depth > 32) { fail("initializer nesting too deep"); }
            var token = tokens[cursor++], args, value;
            if (!token || cursor > end) { fail("unexpected end of " + marker); }
            if (token.type === "string") {
                value = token.value;
                while (tokens[cursor] && tokens[cursor].type === "string") { value += tokens[cursor++].value; }
                return value;
            }
            if (token.type === "number") { return token.value; }
            if (token.value === "{") { return sequence("}", depth); }
            if (token.value === "-") {
                token = tokens[cursor++];
                if (!token || token.type !== "number") { fail("expected negative integer"); }
                return -token.value;
            }
            if (token.type === "word") {
                if (token.value === "NULL") { return null; }
                if (Object.prototype.hasOwnProperty.call(constants, token.value)) { return constants[token.value]; }
                if (visions.indexOf(token.value) >= 0) { return token.value; }
                if (token.value === "MAKE_ROLE_META_P" || token.value === "CNJK") {
                    expect("("); args = sequence(")", depth);
                    if (token.value === "CNJK") {
                        if (args.length !== 2) { fail("CNJK requires two arguments"); }
                        return args;
                    }
                    if (args.length !== 3) { fail("MAKE_ROLE_META_P requires three arguments"); }
                    integer(args[0], 0, 255); integer(args[1], 0, 15); integer(args[2], 0, 3);
                    return ((((args[0] << 6) | (args[1] << 2) | args[2]) << 3) | 3);
                }
            }
            fail("unsupported token " + token.value + " in " + marker);
        }
        declaration.forEach(expect);
        expect("["); expect("]"); expect("=");
        var rows = readValue(0);
        expect(";");
        if (cursor !== end || !Array.isArray(rows) || !rows.length) { fail("invalid or empty table " + marker); }
        return rows;
    }

    function integer(value, min, max) {
        if (typeof value !== "number" || !isFinite(value) || Math.floor(value) !== value || value < min || value > max) { fail("integer out of range: " + value); }
    }
    function rowSize(row, size) {
        if (!Array.isArray(row) || row.length !== size) { fail("unexpected row length (expected " + size + ")"); }
    }
    function date(y, m, d) {
        integer(y, 1900, 9999); integer(m, 1, 12); integer(d, 1, 31);
        var result = new Date(Date.UTC(y, m - 1, d));
        if (result.getUTCFullYear() !== y || result.getUTCMonth() !== m - 1 || result.getUTCDate() !== d) { fail("invalid calendar date"); }
        return result.getTime();
    }

    function parse(text) {
        if (typeof text !== "string") { fail("expected source text"); }
        var tokens = tokenize(text), ids = {};
        var chars = readTable(tokens, "CHARMAP", ["CharMapType", "const", "CharMap"]).map(function (row) {
            rowSize(row, 5); integer(row[0], -2147483648, 4294967295); integer(row[4], 0, 4294967295);
            if (typeof row[1] !== "string" || typeof row[2] !== "string" || visions.indexOf(row[3]) < 0) { fail("invalid character fields"); }
            if (Object.prototype.hasOwnProperty.call(ids, row[0])) { fail("duplicate character ID " + row[0]); }
            ids[row[0]] = true;
            return { id: row[0], cn: row[1], en: row[2], vision: row[3], attrib: row[4] };
        });
        var poolKeys = {};
        var pools = readTable(tokens, "WISHPOOL", ["WishPoolType", "const", "WishPool"]).map(function (row) {
            rowSize(row, 12);
            function idList(list, characterList) {
                if (!Array.isArray(list) || !list.length || list.length > 24) { fail("invalid UP/weapon list"); }
                return list.map(function (id) {
                    integer(id, 0, 4294967295);
                    if (id === constants.FSD) { return null; }
                    if (characterList && id !== 0 && !Object.prototype.hasOwnProperty.call(ids, id)) { fail("unknown character ID " + id); }
                    return id;
                });
            }
            integer(row[3], 0, 255); integer(row[4], 0, 255); integer(row[5], 1, 255);
            if (row[5] === constants.MIXED_POOL_PREVIEW) {
                // Preview dates may be zero placeholders; they have no calendar meaning yet.
                integer(row[6], 0, 65535); integer(row[9], 0, 65535);
                [7, 8, 10, 11].forEach(function (i) { integer(row[i], 0, 255); });
            } else if (date(row[6], row[7], row[8]) > date(row[9], row[10], row[11])) { fail("pool ends before it starts"); }
            var key = row.slice(3, 6).join(".");
            if (poolKeys[key]) { fail("duplicate pool " + key); }
            poolKeys[key] = true;
            return { up5: idList(row[0], true), up4: idList(row[1], true), weapon: idList(row[2], false),
                major: row[3], minor: row[4], half: row[5], sy: row[6], sm: row[7], sd: row[8], ey: row[9], em: row[10], ed: row[11] };
        });
        var jokes = readTable(tokens, "JOKEMAP", ["const", "CynoJoke", "CynoJokes"]).map(function (row) {
            rowSize(row, 2);
            if (typeof row[0] !== "string" || !row[0].length || (row[1] !== null && typeof row[1] !== "string")) { fail("invalid joke fields"); }
            return { q: row[0], a: row[1] };
        });
        return { schemaVersion: 1, chars: chars, pools: pools, jokes: jokes };
    }

    if (typeof WinJS !== "undefined") {
        WinJS.Namespace.define("Gipool.CDataParser", { parse: parse });
    } else {
        self.Gipool = { CDataParser: { parse: parse } };
    }
})();
