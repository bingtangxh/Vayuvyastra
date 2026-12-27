(function () {
    "use strict";

    var ControlConstructor = WinJS.UI.Pages.define("/pages/hub/section1Page.html", {
        ready: function (element) { this._root = element; Gipool.Panels.mount(element, Gipool.Panels.pools); },
        unload: function () { if (this._root) { Gipool.UIWork.dispose(this._root); } }
    });

    WinJS.Namespace.define("HubApps_SectionControls", {
        Section1Control: ControlConstructor
    });
})();
