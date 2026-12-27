(function () {
    "use strict";

    var pending = null;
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
        // Share a single read across consumers; a failed read can be retried.
        loadPackaged: function () {
            if (pending) { return pending; }
            store.error = null;
            pending = Windows.Storage.StorageFile.getFileFromApplicationUriAsync(
                new Windows.Foundation.Uri("ms-appx:///data/gipldata.c")
            ).then(function (file) {
                return Windows.Storage.FileIO.readTextAsync(file, Windows.Storage.Streams.UnicodeEncoding.utf8);
            }).then(function (text) {
                return parseAsync(text);
            }).then(function (data) {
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
