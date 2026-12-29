(function () {
    "use strict";
    var pending = 0;
    function busy() {
        var progress = document.getElementById("app-progress"), ended = false;
        pending++;
        if (progress) { progress.hidden = false; }
        return function () {
            if (ended) { return; }
            ended = true; pending--;
            if (progress) { progress.hidden = pending === 0; }
        };
    }
    // A timer between batches gives the browser a chance to paint and handle input.
    function later(callback) { return setTimeout(callback, 16); }
    function list(root, target, items, build, complete, allItems) {
        var old = target._gipoolList;
        if (old) { old.dispose(); }
        var index = 0, limit = 0, timer = null, finish = null, disposed = false;
        var rows = document.createElement("div"), more = document.createElement("button");
        rows.className = "list-rows"; more.className = "load-more"; more.type = "button"; more.hidden = true;
        while (target.firstChild) { target.removeChild(target.firstChild); }
        target.appendChild(rows);
        if (!allItems) { target.appendChild(more); }
        function stopBusy() { if (finish) { finish(); finish = null; } target.setAttribute("aria-busy", "false"); }
        function updateMore() {
            more.hidden = index >= items.length;
            more.textContent = "加载更多（已显示 " + index + "/" + items.length + "）";
        }
        function tick() {
            timer = null;
            if (disposed || root._gipoolActive === false) { stopBusy(); return; }
            try {
                var fragment = document.createDocumentFragment(), started = Date.now(), count = 0;
                while (index < limit && count < 3 && Date.now() - started < 6) {
                    fragment.appendChild(build(items[index], index)); index++; count++;
                }
                rows.appendChild(fragment);
                if (index < limit) { timer = later(tick); }
                else {
                    stopBusy(); updateMore();
                    if (index === items.length && complete) { var done = complete; complete = null; done(rows); }
                }
            } catch (error) {
                stopBusy(); more.hidden = true;
                var message = document.createElement("p"); message.textContent = "列表加载失败，请重新进入页面重试。"; rows.appendChild(message);
            }
        }
        function resume() {
            if (!disposed && root._gipoolActive !== false && index < limit && timer === null) {
                finish = busy(); target.setAttribute("aria-busy", "true"); timer = later(tick);
            }
        }
        var state = {
            resume: resume,
            pause: function () { if (timer !== null) { clearTimeout(timer); timer = null; } stopBusy(); },
            dispose: function () {
                disposed = true; state.pause();
                var jobs = root._gipoolJobs, i = jobs.indexOf(state);
                if (i >= 0) { jobs.splice(i, 1); }
            }
        };
        target._gipoolList = state;
        (root._gipoolJobs || (root._gipoolJobs = [])).push(state);
        function next() { more.hidden = true; limit = allItems ? items.length : Math.min(items.length, index + 12); resume(); }
        more.addEventListener("click", next);
        if (items.length) { next(); }
        else { updateMore(); if (complete) { complete(rows); } }
        return state;
    }
    function active(root, value) {
        root._gipoolActive = value;
        if (value && root._gipoolInitialize) {
            var init = root._gipoolInitialize; root._gipoolInitialize = null; init();
        }
        (root._gipoolJobs || []).slice().forEach(function (job) { if (value) { job.resume(); } else { job.pause(); } });
    }
    function dispose(root) {
        if (root._gipoolUnsubscribe) { root._gipoolUnsubscribe(); root._gipoolUnsubscribe = null; }
        root._gipoolDisposed = true; root._gipoolInitialize = null;
        root._gipoolCloseDetail = null;
        (root._gipoolJobs || []).slice().forEach(function (job) { job.dispose(); });
    }
    WinJS.Namespace.define("Gipool.UIWork", { busy: busy, list: list, active: active, dispose: dispose, later: later });
})();
