(function () {
    "use strict";

    WinJS.UI.Pages.define("/pages/hub/hub.html", {
        processed: function (element) {
            return WinJS.Resources.processAll(element);
        },
        ready: function (element) {
            this._root = element;
            var roots = element.querySelectorAll(".sectioncontrol"), hub = element.querySelector(".hub");
            if (WinJS.Utilities.isPhone) {
                this._hub = hub;
                this._selection = function () {
                    for (var i = 0; i < roots.length; i++) { Gipool.UIWork.active(roots[i], i === hub.winControl.selectedIndex); }
                };
                hub.addEventListener("selectionchanged", this._selection);
                hub.addEventListener("itemanimationend", this._selection);
                this._selection();
                if (typeof Windows !== "undefined" && Windows.Phone && Windows.Phone.UI && Windows.Phone.UI.Input && Windows.Phone.UI.Input.HardwareButtons) {
                    this._hardwareButtons = Windows.Phone.UI.Input.HardwareButtons;
                    this._backPressed = function (event) {
                        if (event.handled) { return; }
                        var current = roots[hub.winControl.selectedIndex];
                        // Only the visible Pivot item's open detail owns this Back press.
                        if (current && current._gipoolCloseDetail && current._gipoolCloseDetail()) {
                            event.handled = true;
                        }
                    };
                    this._hardwareButtons.addEventListener("backpressed", this._backPressed);
                }
            }
            var status = document.createElement("span");
            status.className = "data-status";
            status.setAttribute("role", "status");
            status.textContent = "正在读取预置数据…";
            // Desktop's single-line ellipsis heading clips a second text line.
            var statusHost = WinJS.Utilities.isPhone
                ? element.querySelector(".titlearea") : element.querySelector("header");
            statusHost.appendChild(status);
            Gipool.Data.loadPackaged().then(function (data) {
                status.textContent = "预置数据：" + data.chars.length + " 个角色条目 · " + data.pools.length + " 期卡池 · " + data.jokes.length + " 条冷笑话";
            }, function () { status.textContent = "预置数据读取失败，请重新启动应用重试"; });
        },
        unload: function () {
            if (this._hardwareButtons) {
                this._hardwareButtons.removeEventListener("backpressed", this._backPressed);
            }
            if (this._hub) {
                this._hub.removeEventListener("selectionchanged", this._selection);
                this._hub.removeEventListener("itemanimationend", this._selection);
            }
            var roots = this._root.querySelectorAll(".sectioncontrol");
            for (var i = 0; i < roots.length; i++) { Gipool.UIWork.dispose(roots[i]); }
        }
    });
})();
