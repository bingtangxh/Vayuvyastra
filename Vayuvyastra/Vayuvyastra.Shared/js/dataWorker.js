/* This worker reads text data only. It has no WinRT or DOM dependencies. */
importScripts("cDataParser.js");
self.onmessage = function (event) {
    "use strict";
    try { self.postMessage({ data: self.Gipool.CDataParser.parse(event.data) }); }
    catch (error) { self.postMessage({ error: error.message || String(error) }); }
};
