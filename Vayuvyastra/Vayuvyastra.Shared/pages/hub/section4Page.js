(function () {
    "use strict";

    var ControlConstructor = WinJS.UI.Pages.define("/pages/hub/section4Page.html", {
        ready: function (element) { this._root = element; Gipool.Panels.mount(element, Gipool.Panels.jokes); },
        unload: function () { if (this._root) { Gipool.UIWork.dispose(this._root); } }
    });

    WinJS.Namespace.define("HubApps_SectionControls", {
        Section4Control: ControlConstructor
    });
})();
