(function () {
    "use strict";

    var pending = null, listeners = [], updateListeners = [];
    function subscribe(list, callback) {
        list.push(callback);
        return function () { var i = list.indexOf(callback); if (i >= 0) { list.splice(i, 1); } };
    }
    function notify(list) {
        list.slice().forEach(function (callback) {
            try { callback(store); } catch (error) { /* A view cannot invalidate a committed snapshot. */ }
        });
    }
    function readPackaged() {
        return Windows.Storage.StorageFile.getFileFromApplicationUriAsync(
            new Windows.Foundation.Uri("ms-appx:///data/gipldata.c")
        ).then(function (file) {
            return Windows.Storage.FileIO.readTextAsync(file, Windows.Storage.Streams.UnicodeEncoding.utf8);
        }).then(parseAsync).then(function (data) { store.source = "packaged"; return data; });
    }
    function readInitial() {
        var folder = Windows.Storage.ApplicationData && Windows.Storage.ApplicationData.current.localFolder;
        if (!folder) { return readPackaged(); }
        return folder.getFileAsync("gipldata-cache.c").then(function (file) {
            return Windows.Storage.FileIO.readTextAsync(file, Windows.Storage.Streams.UnicodeEncoding.utf8);
        }).then(parseAsync).then(function (data) { store.source = "cache"; return data; }, function () { return readPackaged(); });
    }
    function parseAsync(text) {
        if (typeof Worker === "undefined") { return Gipool.CDataParser.parse(text); }
        return new WinJS.Promise(function (complete, error) {
            var worker = new Worker("/js/dataWorker.js"), timeout;
            function close() { clearTimeout(timeout); worker.terminate(); }
            worker.onmessage = function (event) {
                close();
                if (event.data.error) { error(new Error(event.data.error)); }
                else { complete(event.data.data); }
            };
            worker.onerror = function (event) { close(); event.preventDefault(); error(new Error(event.message || "数据解析线程失败")); };
            timeout = setTimeout(function () { close(); error(new Error("数据解析超时")); }, 30000);
            try { worker.postMessage(text); } catch (failure) { close(); error(failure); }
        });
    }
    var store = {
        current: null,
        error: null,
        source: null,
        updateState: "idle",
        updateError: null,
        parseText: parseAsync,
        onChanged: function (callback) { return subscribe(listeners, callback); },
        onUpdateState: function (callback) { return subscribe(updateListeners, callback); },
        setUpdateState: function (state, error) { store.updateState = state; store.updateError = error || null; notify(updateListeners); },
        commit: function (data) { store.current = data; pending = WinJS.Promise.as(data); store.source = "online"; store.error = null; notify(listeners); },
        // Share a single read across consumers; a failed read can be retried.
        loadPackaged: function () {
            if (pending) { return pending; }
            store.error = null;
            pending = readInitial().then(function (data) {
                store.current = data;
                return data;
            }, function (error) {
                pending = null;
                store.error = error;
                return WinJS.Promise.wrapError(error);
            });
            // Also handle parser errors thrown by the preceding success callback.
            pending = pending.then(null, function (error) {
                pending = null;
                store.error = error;
                return WinJS.Promise.wrapError(error);
            });
            return pending;
        }
    };
    WinJS.Namespace.define("Gipool", { Data: store });
})();
