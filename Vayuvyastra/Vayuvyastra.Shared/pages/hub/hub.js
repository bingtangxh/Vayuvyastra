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
            status.textContent = "正在读取本地数据…";
            // Desktop's single-line ellipsis heading clips a second text line.
            var statusHost = WinJS.Utilities.isPhone
                ? element.querySelector(".titlearea") : element.querySelector("header");
            statusHost.appendChild(status);
            function updateStatus() {
                var data = Gipool.Data.current;
                var state = Gipool.Data.updateState;
                var suffix = { checking: "正在检查更新…", updated: "更新成功", unchanged: "已是最新" }[state] || "";
                if (state === "failed") {
                    var error = Gipool.Data.updateError;
                    suffix = error ? (error.message || String(error)) : "无法获取更新原因";
                }
                var latestCharacter = null, latestPool = null;
                if (data) {
                    data.chars.forEach(function (c) {
                        if (c.attrib !== 256 && (!latestCharacter || c.id > latestCharacter.id)) { latestCharacter = c; }
                    });
                    data.pools.forEach(function (p) {
                        if (!latestPool || Gipool.Queries.start(p) > Gipool.Queries.start(latestPool) ||
                            (Gipool.Queries.start(p) === Gipool.Queries.start(latestPool) &&
                            (p.major > latestPool.major || (p.major === latestPool.major &&
                            (p.minor > latestPool.minor || (p.minor === latestPool.minor && p.half > latestPool.half)))))) { latestPool = p; }
                    });
                }
                status.textContent = data
                    ? "更新至：" + (latestCharacter ? latestCharacter.cn : "暂无角色") + " · " +
                        (latestPool ? latestPool.major + "." + latestPool.minor + "." + latestPool.half : "暂无卡池") + (suffix ? " · " + suffix : "")
                    : (suffix || (Gipool.Data.error ? (Gipool.Data.error.message || String(Gipool.Data.error)) : "正在读取本地数据…"));
            }
            if (Gipool.Data.onChanged) { this._dataChanged = Gipool.Data.onChanged(updateStatus); }
            if (Gipool.Data.onUpdateState) { this._updateChanged = Gipool.Data.onUpdateState(updateStatus); }
            Gipool.Data.loadPackaged().then(updateStatus, updateStatus);
        },
        unload: function () {
            if (this._dataChanged) { this._dataChanged(); }
            if (this._updateChanged) { this._updateChanged(); }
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
