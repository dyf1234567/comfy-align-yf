export function installToolbar({ canvas, panel, controls, inputs, setRange, selected, run, preview, clear, open, enabled }) {
    const bar = document.createElement("div");
    bar.id = "yf-quick";
    bar.hidden = true;
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "YF 快速排版");
    bar.innerHTML = `
    <style>
    #yf-quick {
        position:fixed;z-index:1001;display:flex;align-items:center;gap:3px;
        box-sizing:border-box;max-width:96vw;overflow-x:auto;padding:5px;
        background:var(--comfy-input-bg,#292929);color:var(--input-text,#eee);
        border:1px solid var(--border-color,#555);border-radius:13px;
        box-shadow:0 6px 24px #0004;font:12px system-ui;white-space:nowrap
    }
    #yf-quick[hidden],#yf-quick [hidden]{display:none}
    #yf-quick button,#yf-quick input {border:0;border-radius:7px;background:none;color:inherit;font:inherit}
    #yf-quick button {height:32px;min-width:31px;display:grid;place-items:center;cursor:pointer;padding:0 6px}
    #yf-quick button:hover,#yf-quick button[aria-pressed=true] {background:#386bc9;color:white}
    #yf-quick button:disabled {opacity:.35;cursor:default;background:none}
    #yf-quick svg {width:19px;height:19px}
    #yf-quick label {padding-left:6px;border-left:1px solid #8886}
    #yf-quick input {width:54px;box-sizing:border-box;padding:6px 2px;background:#8882;text-align:center}
    #yf-quick .grip {color:#82acff;font-weight:700;cursor:grab;touch-action:none;user-select:none;padding:8px}
    </style>
    <span class="grip" title="拖动工具栏">⠿ YF</span>
    <button title="固定在当前位置" aria-label="固定工具栏" aria-pressed="false">固定</button>
    <button title="折叠工具栏" aria-label="折叠工具栏">−</button>`;
    const [pin, fold] = bar.querySelectorAll("button");
    const grip = bar.querySelector(".grip");
    const actions = [];
    for (const [action, control] of controls) {
        if (!control.querySelector("svg") && !action.startsWith("even")) continue;
        const button = control.cloneNode(true);
        if (action.startsWith("even")) {
            button.title = control.textContent;
            button.setAttribute("aria-label", control.textContent);
            button.innerHTML = `<svg viewBox="0 0 20 20" fill="currentColor">
                <g transform="rotate(${action === "evenX" ? 0 : 90} 10 10)">
                <path d="M2 3h2v14H2zM8 5h4v10H8zM16 3h2v14h-2z"/></g></svg>`;
        }
        button.onpointerenter = () => { if (!button.disabled) preview(action, ""); };
        button.onpointerleave = clear;
        button.onclick = () => run(action);
        actions.push(button);
    }
    const fields = ["水平", "垂直"].map((name, i) => {
        const label = document.createElement("label");
        label.textContent = i ? "↕ " : "↔ ";
        label.title = name + "间距 · 回车应用";
        const field = document.createElement("input");
        field.type = "number";
        field.min = "0";
        field.required = true;
        field.setAttribute("aria-label", "快速" + name + "间距");
        field.onkeydown = event => {
            event.stopPropagation();
            if (event.key === "Escape") {
                field.value = inputs[i].value;
                canvas.canvas.focus();
            }
            if (event.key !== "Enter" || !field.reportValidity()) return;
            event.preventDefault();
            setRange(inputs[i], field.valueAsNumber);
            run(i ? "gapY" : "gapX");
        };
        label.append(field);
        actions.push(label);
        return field;
    });
    const more = document.createElement("button");
    more.textContent = "更多";
    more.onclick = open;
    actions.push(more);
    bar.append(...actions);
    document.body.append(bar);
    let fixed = false, folded = false, position, dragging, frame;
    function place(x, y) {
        bar.style.left = Math.max(0, Math.min(x, innerWidth - bar.offsetWidth)) + "px";
        bar.style.top = Math.max(0, Math.min(y, innerHeight - bar.offsetHeight)) + "px";
    }
    function update() {
        frame = 0;
        const count = canvas.selectedItems.size >= 2 && !canvas.isDragging ? selected().length : 0;
        const hide = !enabled() || panel.matches(":popover-open") || canvas.state.readOnly || (!fixed && count < 2);
        if (!bar.hidden && hide) clear();
        bar.hidden = hide;
        if (hide) return;
        for (const button of bar.querySelectorAll("button")) {
            if (button !== pin && button !== fold && button !== more) button.disabled = count < 2;
        }
        fields.forEach((field, i) => {
            field.disabled = count < 2;
            if (document.activeElement !== field) field.value = inputs[i].value;
        });
        if (position) return place(...position);
        const bounds = canvas.canvas.getBoundingClientRect();
        place(bounds.left + (bounds.width - bar.offsetWidth) / 2, bounds.bottom - bar.offsetHeight - 62);
    }
    function schedule() {
        if (!frame) frame = requestAnimationFrame(update);
    }
    pin.onclick = () => {
        fixed = !fixed;
        pin.setAttribute("aria-pressed", String(fixed));
        pin.textContent = fixed ? "取消固定" : "固定";
        position = fixed ? [bar.offsetLeft, bar.offsetTop] : null;
        schedule();
    };
    fold.onclick = () => {
        folded = !folded;
        for (const item of actions) item.hidden = folded;
        fold.textContent = folded ? "+" : "−";
        fold.title = folded ? "展开工具栏" : "折叠工具栏";
        fold.setAttribute("aria-label", fold.title);
        schedule();
    };
    grip.onpointerdown = event => {
        if (event.button) return;
        dragging = [event.clientX - bar.offsetLeft, event.clientY - bar.offsetTop];
        grip.setPointerCapture(event.pointerId);
    };
    grip.onpointermove = event => {
        if (!dragging) return;
        position = [event.clientX - dragging[0], event.clientY - dragging[1]];
        place(...position);
    };
    grip.onlostpointercapture = () => dragging = null;
    panel.addEventListener("toggle", schedule);
    canvas.canvas.addEventListener("litegraph:dragging-items-changed", schedule);
    canvas.canvas.addEventListener("litegraph:read-only-changed", schedule);
    window.addEventListener("pointerup", schedule, true);
    canvas.canvas.addEventListener("keyup", schedule, true);
    window.addEventListener("resize", schedule);
    schedule();
    return schedule;
}
