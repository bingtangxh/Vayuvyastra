(function () {
    "use strict";
    var url = "https://raw.githubusercontent.com/bingtangxh/gipool/main/gipldata.c";
    var pending = null, started = false;
    function download() {
        return new WinJS.Promise(function (complete, error) {
            var xhr = new XMLHttpRequest(), settled = false;
            function fail(message) {
                if (settled) { return; }
                settled = true; error(new Error(message));
            }
            xhr.open("GET", url, true);
            xhr.timeout = 20000;
            xhr.setRequestHeader("Cache-Control", "no-cache");
            xhr.onload = function () {
                if (settled) { return; }
                if (xhr.status !== 200) { fail("HTTP " + xhr.status); return; }
                var text = xhr.responseText;
                if (!text || text.length > 2 * 1024 * 1024) { fail("下载的数据为空或过大"); return; }
                settled = true; complete(text);
            };
            xhr.onerror = function () { fail("无法连接数据源"); };
            xhr.ontimeout = function () { fail("下载超时"); };
            xhr.onabort = function () { fail("下载已取消"); };
            xhr.send();
        });
    }
    function save(text) {
        var storage = Windows.Storage, folder = storage.ApplicationData.current.localFolder;
        // Rename only after a complete write. The previous cache survives a failed write.
        return folder.createFileAsync("gipldata-cache.tmp", storage.CreationCollisionOption.replaceExisting).then(function (file) {
            return storage.FileIO.writeTextAsync(file, text, storage.Streams.UnicodeEncoding.utf8).then(function () {
                return file.renameAsync("gipldata-cache.c", storage.NameCollisionOption.replaceExisting);
            });
        });
    }
    function check() {
        if (pending) { return pending; }
        var dataStore = Gipool.Data, parsed, source;
        var endBusy = Gipool.UIWork ? Gipool.UIWork.busy() : function () {};
        dataStore.setUpdateState("checking");
        var initial = dataStore.current ? WinJS.Promise.as(dataStore.current) : dataStore.loadPackaged().then(null, function () { return null; });
        pending = initial.then(download).then(function (text) {
            source = text;
            return dataStore.parseText(text);
        }).then(function (data) {
            parsed = data;
            return save(source);
        }).then(function () {
            var unchanged = dataStore.current && JSON.stringify(dataStore.current) === JSON.stringify(parsed);
            if (!unchanged) { dataStore.commit(parsed); }
            dataStore.setUpdateState(unchanged ? "unchanged" : "updated");
            endBusy();
            pending = null;
            return { updated: !unchanged };
        }, function (error) {
            pending = null; dataStore.setUpdateState("failed", error); endBusy();
            // Background failures are reported as state, never as unhandled rejections.
            return { updated: false, error: error };
        });
        return pending;
    }
    WinJS.Namespace.define("Gipool.Updater", {
        check: check,
        start: function () { if (!started) { started = true; return check(); } return pending; }
    });
})();
