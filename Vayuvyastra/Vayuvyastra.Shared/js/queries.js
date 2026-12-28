(function () {
    "use strict";
    var day = 86400000;
    var elements = { VISION_OTHER: "其他", PYRO: "火", HYDRO: "水", ANEMO: "风", ELECTRO: "雷", DENDRO: "草", CRYO: "冰", GEO: "岩" };
    function dateText(y, m, d) { return y + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d; }
    function isPreview(p) { return p.half === 20; }
    function version(p) { return p.major + "." + p.minor + (isPreview(p) ? "（期次待定）" : "." + p.half); }
    function start(p) { return isPreview(p) ? Infinity : new Date(p.sy, p.sm - 1, p.sd, p.half % 10 === 1 ? 11 : 18).getTime(); }
    function end(p) { var h = p.half % 10; return isPreview(p) ? Infinity : new Date(p.ey, p.em - 1, p.ed, h === 1 ? 18 : h === 2 ? 15 : 0).getTime(); }
    function phase(p, now) { return isPreview(p) ? "preview" : now < start(p) ? "future" : now <= end(p) ? "live" : "past"; }
    function newestFirst(a, b) {
        if (isPreview(a) !== isPreview(b)) { return isPreview(a) ? -1 : 1; }
        return isPreview(a) ? b.major - a.major || b.minor - a.minor : start(b) - start(a) || b.half - a.half;
    }
    function role(c) {
        var a = c.attrib;
        if (a === 0 || a === 1) { return "旅行者"; }
        if (a === 2) { return "联动角色"; }
        if (a === 4) { return "四星"; }
        if (a === 5) { return "限定五星"; }
        if ((a & 3) === 3) {
            return a === 3 ? "开服常驻五星" : "常驻五星（" + ((a >> 9) & 255) + "." + ((a >> 5) & 15) + "." + ((a >> 3) & 3) + " 加入常驻）";
        }
        return "其他";
    }
    function create(data) {
        var byId = {}, history = {}, majors = {};
        var chars = data.chars.filter(function (c) { return c.attrib !== 256; });
        chars.forEach(function (c) { byId[c.id] = c; history[c.id] = []; });
        data.pools.forEach(function (p) {
            majors[p.major] = true;
            var seen = {};
            p.up5.concat(p.up4).forEach(function (id) {
                if (id !== null && id !== 0 && byId[id] && !seen[id]) { history[id].push(p); seen[id] = true; }
            });
        });
        Object.keys(history).forEach(function (id) { history[id].sort(newestFirst); });
        var newestPools = data.pools.slice().sort(newestFirst);
        function currentPools(now) {
            var pools = [], futureCount = 0, publishedFutureCount = 0;
            for (var i = 0; i < newestPools.length; i++) {
                var p = newestPools[i], state = phase(p, now);
                if (state === "preview") { continue; }
                if (state === "past") { break; }
                // Mixed wishes use [0] for no four-star UP; only FSD/null means unpublished.
                var published = p.up4.indexOf(null) < 0;
                if (state === "future") {
                    futureCount++;
                    if (published) { publishedFutureCount++; }
                } else if (published) { pools.push(p); }
            }
            return { pools: pools, futureCount: futureCount, publishedFutureCount: publishedFutureCount,
                clockMayBeEarly: publishedFutureCount >= 2 || futureCount >= 5 };
        }
        function canFindCharacters(query, element, enLength) {
            query = query.trim().toLowerCase();
            return !!(element || (Number(enLength) > 0 && Math.floor(Number(enLength)) === Number(enLength)) || query);
        }
        return {
            chars: chars, byId: byId, history: history, jokes: data.jokes,
            majorVersions: Object.keys(majors).map(Number).sort(function (a, b) { return b - a; }),
            currentPools: currentPools,
            pools: function (ver, type, liveOnly, now) {
                var source = liveOnly ? currentPools(now).pools : newestPools;
                return source.filter(function (p) {
                    return (!ver || String(p.major) === String(ver)) &&
                        (!type || (type === "mixed" ? p.half >= 10 : p.half < 10));
                });
            },
            canFindCharacters: canFindCharacters,
            findCharacters: function (query, element, cnLength, enLength) {
                query = query.trim().toLowerCase();
                if (!query && !element && !cnLength && !enLength) {
                    return chars.slice().sort(function (a, b) { return b.id - a.id; }).slice(0, 6);
                }
                if (!canFindCharacters(query, element, enLength)) { return []; }
                return chars.filter(function (c) {
                    return (!query || (c.cn + "\n" + c.en).toLowerCase().indexOf(query) >= 0) &&
                        (!element || c.vision === element) && (!cnLength || c.cn.length === Number(cnLength)) && (!enLength || c.en.length === Number(enLength));
                }).sort(function (a, b) { return b.id - a.id; });
            },
            rank: function (star, ascending, now) {
                return chars.filter(function (c) { return star === "perm" ? (c.attrib & 3) === 3 : c.attrib === Number(star); }).map(function (c) {
                    // Announced future pools must not replace a character's actual last UP.
                    var begun = history[c.id].filter(function (p) { return !isPreview(p) && start(p) <= now; });
                    var last = begun.length ? begun[0] : null;
                    var live = begun.some(function (p) { return phase(p, now) === "live"; });
                    return { character: c, pool: last, live: live, days: last ? (live ? 0 : Math.max(0, Math.ceil((now - end(last)) / day))) : null };
                }).sort(function (a, b) {
                    if (a.days === null || b.days === null) { return a.days === b.days ? a.character.id - b.character.id : a.days === null ? 1 : -1; }
                    return (ascending ? a.days - b.days : b.days - a.days) || a.character.id - b.character.id;
                });
            }
        };
    }
    WinJS.Namespace.define("Gipool.Queries", { create: create, elements: elements, role: role, version: version,
        dateText: dateText, start: start, end: end, phase: phase, isPreview: isPreview });
})();
