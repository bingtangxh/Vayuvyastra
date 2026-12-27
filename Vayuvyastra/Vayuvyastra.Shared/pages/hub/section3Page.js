(function () {
    "use strict";

    var ControlConstructor = WinJS.UI.Pages.define("/pages/hub/section3Page.html", {
        ready: function (element) { this._root = element; Gipool.Panels.mount(element, Gipool.Panels.characters); },
        unload: function () { if (this._root) { Gipool.UIWork.dispose(this._root); } }
    });

    WinJS.Namespace.define("HubApps_SectionControls", {
        Section3Control: ControlConstructor
    });
})();
