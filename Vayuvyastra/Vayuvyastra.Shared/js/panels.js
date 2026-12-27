(function () {
    "use strict";
    var Q = Gipool.Queries;
    var cachedData = null, cachedModel = null;
    function node(tag, text, className) {
        var el = document.createElement(tag);
        if (text !== undefined) { el.textContent = text; }
        if (className) { el.className = className; }
        return el;
    }
    function clear(el) { while (el.firstChild) { el.removeChild(el.firstChild); } }
    function option(select, value, text) { var el = node("option", text); el.value = value; select.appendChild(el); }
    function options(select, values) { clear(select); values.forEach(function (v) { option(select, v[0], v[1]); }); }
    function select(root, id) { return root.querySelector("#" + id); }
    function empty(target, message) { target.appendChild(node("p", message, "empty-state")); }
    function dates(p) { return Q.dateText(p.sy, p.sm, p.sd) + " ～ " + Q.dateText(p.ey, p.em, p.ed); }
    function phaseText(p) { return { future: "即将开放", live: "进行中", past: "已结束" }[Q.phase(p, Date.now())]; }
    function poolTitle(p) { return "版本 " + Q.version(p) + " · " + (p.half >= 10 ? "集录/溯光祈愿" : p.half === 1 ? "上半" : p.half === 2 ? "下半" : "加场"); }
    function begin(root) {
        var data = Gipool.Data.current;
        if (!data) {
            var target = root.querySelector(".result-region") || root.querySelector(".joke-card");
            clear(target); empty(target, "预置数据读取失败，请重新启动应用重试。");
            return null;
        }
        var controls = root.querySelectorAll("input, select, button");
        for (var i = 0; i < controls.length; i++) { controls[i].disabled = false; }
        if (cachedData !== data) { cachedModel = Q.create(data); cachedData = data; }
        return cachedModel;
    }
    function detail(root, model, id, trigger) {
        var c = model.byId[id];
        if (!c) { return; }
        var panel = root.querySelector(".gipool-panel"), result = root.querySelector(".result-region"), controls = root.querySelector(".query-controls");
        var box = node("div", undefined, "character-detail"), scroll = panel.scrollTop;
        var close = node("button", "返回列表"); close.type = "button";
        box.appendChild(close);
        var title = node("h3", c.cn + " · " + c.en); title.tabIndex = -1; box.appendChild(title);
        box.appendChild(node("p", "ID " + c.id + " · " + Q.elements[c.vision] + " · " + Q.role(c)));
        var hist = model.history[id];
        box.appendChild(node("p", "UP 记录共 " + hist.length + " 期（包含已公布的未来卡池）"));
        var records = node("div"); box.appendChild(records);
        var detailJob = Gipool.UIWork.list(root, records, hist, function (p) {
            var card = node("article", undefined, "data-card");
            card.appendChild(node("h4", poolTitle(p) + " · " + phaseText(p)));
            card.appendChild(node("p", dates(p)));
            [p.up5, p.up4].forEach(function (list, i) {
                var names = list.filter(function (x) { return x !== 0; }).map(function (x) { return x === null ? "待公布" : model.byId[x] ? model.byId[x].cn : "未知角色"; });
                if (names.length) { card.appendChild(node("p", (i ? "四星：" : "五星：") + names.join("、"))); }
            });
            return card;
        });
        if (!hist.length) { empty(box, "暂无 UP 记录。"); }
        controls.hidden = true; result.hidden = true;
        panel.appendChild(box); panel.scrollTop = 0; title.focus();
        function returnToList() {
            if (root._gipoolDisposed || !box.parentNode) { return false; }
            root._gipoolCloseDetail = null;
            detailJob.dispose();
            if (result._gipoolList) { result._gipoolList.resume(); }
            panel.removeChild(box); controls.hidden = false; result.hidden = false;
            if (trigger) { trigger.focus(); }
            panel.scrollTop = scroll;
            return true;
        }
        root._gipoolCloseDetail = returnToList;
        close.addEventListener("click", returnToList);
        if (result._gipoolList) { result._gipoolList.pause(); }
    }
    function characterButton(root, model, id) {
        var c = model.byId[id], button = node("button", c.cn, "character-link");
        button.type = "button";
        button.addEventListener("click", function () { detail(root, model, id, button); });
        return button;
    }
    function pools(root) {
        var model = begin(root); if (!model) { return; }
        var version = select(root, "pool-version"), type = select(root, "pool-type"), live = select(root, "pool-live"), result = select(root, "pool-list");
        options(version, model.majorVersions.map(function (major) { return [String(major), major + ".x"]; }));
        if (model.majorVersions.length) { version.value = String(model.majorVersions[0]); }
        options(type, [["", "全部祈愿"], ["char", "角色活动祈愿"], ["mixed", "集录/溯光祈愿"]]);
        function render() {
            var list = model.pools(version.value, type.value, live.checked, Date.now());
            Gipool.UIWork.list(root, result, list, function (p) {
                var card = node("article", undefined, "data-card");
                card.appendChild(node("h3", poolTitle(p)));
                card.appendChild(node("p", phaseText(p) + " · " + dates(p), "panel-note"));
                [p.up5, p.up4].forEach(function (ids, index) {
                    var row = node("div", undefined, "up-characters"); row.appendChild(node("span", index ? "四星：" : "五星："));
                    var count = 0;
                    ids.forEach(function (id) {
                        if (id === null) { row.appendChild(node("span", "待公布")); count++; }
                        else if (id !== 0 && model.byId[id]) { row.appendChild(characterButton(root, model, id)); count++; }
                    });
                    if (count) { card.appendChild(row); }
                });
                return card;
            });
            result.insertBefore(node("p", "共 " + list.length + " 期", "result-count"), result.firstChild);
            if (!list.length) { empty(result, "没有符合条件的卡池。"); }
        }
        version.addEventListener("change", render); type.addEventListener("change", render); live.addEventListener("change", render); render();
    }
    function rank(root) {
        var model = begin(root); if (!model) { return; }
        var star = select(root, "rank-star"), sort = select(root, "rank-sort"), result = select(root, "rank-list");
        options(star, [["5", "限定五星"], ["4", "四星"]]); options(sort, [["desc", "等待时间从长到短"], ["asc", "等待时间从短到长"]]);
        function render() {
            Gipool.UIWork.list(root, result, model.rank(star.value, sort.value === "asc", Date.now()), function (r, i) {
                var card = node("article", undefined, "data-card");
                card.appendChild(node("span", (i + 1) + ". ")); card.appendChild(characterButton(root, model, r.character.id));
                card.appendChild(node("p", r.live ? "正在 UP" : r.days === null ? "尚无已开始的 UP 记录" : r.days + " 天未复刻", "rank-days"));
                if (r.pool) { card.appendChild(node("p", "最近 UP：" + Q.version(r.pool) + " · " + dates(r.pool), "panel-note")); }
                return card;
            });
            var note = node("div", undefined, "permanent-characters");
            note.appendChild(node("h3", "常驻五星"));
            model.chars.filter(function (c) { return (c.attrib & 3) === 3; }).forEach(function (c) { note.appendChild(characterButton(root, model, c.id)); });
            result.appendChild(note);
        }
        star.addEventListener("change", render); sort.addEventListener("change", render); render();
    }
    function characters(root) {
        var model = begin(root); if (!model) { return; }
        var search = select(root, "character-search"), element = select(root, "character-element"), cn = select(root, "character-cn-length"), en = select(root, "character-en-length");
        var id = select(root, "character-id"), go = select(root, "character-go"), reset = select(root, "character-clear"), result = select(root, "character-list");
        options(element, [["", "请选择"]]);
        ["ANEMO", "GEO", "ELECTRO", "DENDRO", "HYDRO", "PYRO", "CRYO", "VISION_OTHER"].forEach(function (key) { option(element, key, Q.elements[key]); });
        [cn, en].forEach(function (control, i) {
            options(control, [["", "不限"]]); var lengths = {};
            model.chars.forEach(function (c) { lengths[(i ? c.en : c.cn).length] = true; });
            Object.keys(lengths).map(Number).sort(function (a, b) { return a - b; }).forEach(function (length) { option(control, String(length), String(length)); });
        });
        var message = node("p", "", "panel-note"); message.setAttribute("role", "status"); id.parentNode.appendChild(message);
        function render() {
            var list = model.findCharacters(search.value, element.value, cn.value, en.value, id.value);
            Gipool.UIWork.list(root, result, list, function (c) {
                var card = node("article", undefined, "data-card"); card.appendChild(characterButton(root, model, c.id));
                card.appendChild(node("p", c.en));
                card.appendChild(node("p", "ID " + c.id + " · " + Q.elements[c.vision] + " · " + Q.role(c), "panel-note"));
                return card;
            });
            result.insertBefore(node("p", "共 " + list.length + " 位角色", "result-count"), result.firstChild);
            if (!list.length) {
                empty(result, model.canFindCharacters(search.value, element.value, en.value, id.value)
                    ? "没有符合条件的角色。"
                    : "请选择元素，或输入精确角色名、有效角色 ID，或指定英文名长度。仅指定中文名长度仍需选择元素。");
            }
        }
        function lookup() {
            var value = id.value.trim();
            if (!/^\d+$/.test(value) || !model.byId[Number(value)]) { message.textContent = "请输入有效的角色 ID。"; return; }
            message.textContent = ""; detail(root, model, Number(value), go);
        }
        var searchTimer = null, searchDirty = false;
        var searchJob = {
            resume: function () { if (searchDirty) { searchDirty = false; render(); } },
            pause: function () { if (searchTimer !== null) { clearTimeout(searchTimer); searchTimer = null; } },
            dispose: function () { searchJob.pause(); searchDirty = false; }
        };
        (root._gipoolJobs || (root._gipoolJobs = [])).push(searchJob);
        function scheduleSearch() {
            searchJob.pause();
            searchDirty = true;
            searchTimer = setTimeout(function () { searchTimer = null; searchDirty = false; render(); }, 180);
        }
        search.addEventListener("input", scheduleSearch);
        id.addEventListener("input", function () { message.textContent = ""; scheduleSearch(); });
        [element, cn, en].forEach(function (control) { control.addEventListener("change", render); });
        go.addEventListener("click", lookup);
        id.addEventListener("keydown", function (event) { if (event.key === "Enter" || event.keyCode === 13) { event.preventDefault(); lookup(); } });
        reset.addEventListener("click", function () { searchJob.pause(); searchDirty = false; search.value = ""; element.value = ""; cn.value = ""; en.value = ""; id.value = ""; message.textContent = ""; render(); });
        render();
    }
    function jokes(root) {
        var model = begin(root); if (!model) { return; }
        var question = select(root, "joke-question"), answer = select(root, "joke-answer"), status = select(root, "joke-status"), reveal = select(root, "joke-reveal"), next = select(root, "joke-next");
        var order = [], index = 0, shown = 0, previous = -1;
        function draw() {
            if (!model.jokes.length) { question.textContent = "暂无冷笑话"; reveal.disabled = true; next.disabled = true; return; }
            if (index >= order.length) {
                order = model.jokes.map(function (_, i) { return i; });
                for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
                if (order.length > 1 && order[0] === previous) { var first = order[0]; order[0] = order[1]; order[1] = first; }
                index = 0;
            }
            previous = order[index++]; var joke = model.jokes[previous]; shown++;
            question.textContent = joke.q; answer.textContent = joke.a === null ? "这条冷笑话没有单独的答案。" : joke.a;
            answer.hidden = true; reveal.disabled = false; reveal.setAttribute("aria-expanded", "false");
            status.textContent = "第 " + shown + " 条 · 本轮 " + index + "/" + order.length + " · 共 " + model.jokes.length + " 条";
        }
        reveal.setAttribute("aria-controls", "joke-answer");
        reveal.addEventListener("click", function () { answer.hidden = false; reveal.disabled = true; reveal.setAttribute("aria-expanded", "true"); });
        next.addEventListener("click", draw); draw();
    }
    function mount(root, initialize) {
        if (WinJS.Utilities.isPhone) { root._gipoolActive = false; }
        var endBusy = Gipool.UIWork.busy();
        Gipool.Data.loadPackaged().then(function () {
            endBusy();
            if (root._gipoolDisposed) { return; }
            root._gipoolInitialize = function () { initialize(root); };
            if (root._gipoolActive !== false) { Gipool.UIWork.active(root, true); }
        }, function () { endBusy(); if (!root._gipoolDisposed) { initialize(root); } });
    }
    WinJS.Namespace.define("Gipool.Panels", { pools: pools, rank: rank, characters: characters, jokes: jokes, mount: mount });
})();
