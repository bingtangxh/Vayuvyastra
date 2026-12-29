// Minimal DOM substitute for event/rendering tests; not a browser layout engine.
"use strict";
class Element {
    constructor(tag, document) {
        this.tagName = tag.toLowerCase(); this.document = document;
        this.children = []; this.parentNode = null; this.listeners = {};
        this.attributes = {}; this._text = ""; this._value = null;
        this.hidden = false; this.disabled = false; this.checked = false;
        this.scrollTop = 0; this.id = ""; this.className = "";
    }
    get firstChild() { return this.children[0] || null; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(""); }
    set textContent(text) { this.children.forEach(child => { child.parentNode = null; }); this.children = []; this._text = String(text); }
    get value() {
        if (this.tagName === "select") {
            const selected = this.children.find(child => child.value === this._value) || this.children[0];
            return selected ? selected.value : "";
        }
        return this._value === null ? (this.tagName === "option" ? this.textContent : "") : this._value;
    }
    set value(value) { this._value = String(value); }
    appendChild(child) {
        if (child.tagName === "#fragment") {
            child.children.slice().forEach(node => { child.removeChild(node); this.appendChild(node); }); return child;
        }
        this.children.push(child); child.parentNode = this; return child;
    }
    insertBefore(child, reference) {
        const index = this.children.indexOf(reference);
        if (index < 0) { return this.appendChild(child); }
        this.children.splice(index, 0, child); child.parentNode = this; return child;
    }
    removeChild(child) { this.children.splice(this.children.indexOf(child), 1); child.parentNode = null; return child; }
    replaceChild(child, old) { const index = this.children.indexOf(old); this.children[index] = child; child.parentNode = this; old.parentNode = null; return old; }
    cloneNode(deep) {
        const clone = new Element(this.tagName, this.document);
        for (const key of ["className", "id", "_text", "_value", "hidden", "disabled", "checked", "type"]) { clone[key] = this[key]; }
        clone.attributes = Object.assign({}, this.attributes);
        if (deep) { this.children.forEach(child => clone.appendChild(child.cloneNode(true))); }
        return clone;
    }
    setAttribute(key, value) { this.attributes[key] = String(value); if (key === "id" || key === "class") { this[key === "class" ? "className" : key] = value; } }
    getAttribute(key) { return this.attributes[key]; }
    addEventListener(type, handler) { (this.listeners[type] || (this.listeners[type] = [])).push(handler); }
    removeEventListener(type, handler) {
        const listeners = this.listeners[type] || [], index = listeners.indexOf(handler);
        if (index >= 0) { listeners.splice(index, 1); }
    }
    fire(type, extra = {}) {
        if (this.disabled) { return; }
        if (this.tagName === "input" && this.type === "radio" && type === "change") {
            const name = this.getAttribute("name");
            this.document.root.querySelectorAll("input").forEach(input => { if (input.type === "radio" && input.getAttribute("name") === name) { input.checked = input === this; } });
        }
        const event = Object.assign({ target: this, preventDefault() {} }, extra);
        (this.listeners[type] || []).forEach(handler => handler(event));
        if (this.document.flush) { this.document.flush(); }
    }
    focus() { this.document.activeElement = this; }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    querySelectorAll(selector) {
        const result = [], selectors = selector.split(",").map(s => s.trim());
        function matches(el, s) {
            return s[0] === "#" ? el.id === s.slice(1) : s[0] === "." ? el.className.split(/\s+/).includes(s.slice(1)) : el.tagName === s;
        }
        function visit(el) { el.children.forEach(child => { if (selectors.some(s => matches(child, s))) { result.push(child); } visit(child); }); }
        visit(this); return result;
    }
}
function documentFor(html) {
    const document = {
        activeElement: null,
        createElement(tag) { return new Element(tag, document); },
        createDocumentFragment() { return new Element("#fragment", document); },
        getElementById(id) { return root.querySelector("#" + id); }
    };
    const root = document.createElement("root"), stack = [root];
    document.root = root;
    // Test fixtures are the actual static panel fragments, which have no inline scripts.
    const body = html.match(/<body>([\s\S]*?)<\/body>/i)[1];
    for (const token of body.match(/<[^>]*>|[^<]+/g)) {
        if (token.startsWith("</")) { stack.pop(); continue; }
        if (token.startsWith("<")) {
            const tag = token.match(/^<([\w-]+)/)[1];
            const el = document.createElement(tag);
            const attrs = token.slice(tag.length + 1, token.length - 1);
            for (const m of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
                el.setAttribute(m[1], m[2] || "");
                if (m[1] === "type") { el.type = m[2]; }
                if (["hidden", "disabled", "checked"].includes(m[1])) { el[m[1]] = true; }
                if (m[1] === "value") { el.value = m[2]; }
            }
            stack[stack.length - 1].appendChild(el);
            if (!["input", "br", "hr", "img", "meta", "link"].includes(tag)) { stack.push(el); }
        } else {
            const text = document.createElement("#text"); text.textContent = token;
            stack[stack.length - 1].appendChild(text);
        }
    }
    return { document, root };
}
module.exports = documentFor;
