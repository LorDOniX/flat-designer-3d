type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { class?: string; style?: string; dataset?: Record<string, string> };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") el.className = String(value);
      else if (key === "style") el.setAttribute("style", String(value));
      else if (key === "dataset") Object.assign(el.dataset, value);
      else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value as EventListener);
      else if (key in el) (el as unknown as Record<string, unknown>)[key] = value;
      else el.setAttribute(key, String(value));
    }
  }
  append(el, children);
  return el;
}

function append(el: HTMLElement, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : String(c));
  }
}

const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

export interface NumberOpts {
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  /** Displayed value = model value * factor (e.g. 100 for cm). */
  factor?: number;
  key?: string;
}

export function numberField(label: string, value: number, onChange: (v: number) => void, opts: NumberOpts = {}) {
  const factor = opts.factor ?? 1;
  const input = h("input", {
    type: "number",
    value: String(round(value * factor, 3)),
    step: String(opts.step ?? 0.01),
    min: opts.min !== undefined ? String(opts.min * factor) : undefined,
    max: opts.max !== undefined ? String(opts.max * factor) : undefined,
    dataset: opts.key ? { key: opts.key } : undefined,
    onchange: () => {
      const v = parseFloat(input.value.replace(",", "."));
      if (Number.isFinite(v)) onChange(v / factor);
    },
  });
  return h("label", { class: "field" }, h("span", null, label), h("span", { class: "input-unit" }, input, opts.unit ? h("em", null, opts.unit) : null));
}

export function textField(label: string, value: string, onChange: (v: string) => void, key?: string, placeholder = "") {
  const input = h("input", { type: "text", value, placeholder, dataset: key ? { key } : undefined, onchange: () => onChange(input.value) });
  return h("label", { class: "field" }, h("span", null, label), input);
}

export function colorField(label: string, value: string, onChange: (v: string) => void, key?: string) {
  const input = h("input", { type: "color", value, dataset: key ? { key } : undefined, onchange: () => onChange(input.value) });
  return h("label", { class: "field" }, h("span", null, label), input);
}

export function selectField<T extends string>(
  label: string,
  value: T,
  options: { id: T; title: string }[],
  onChange: (v: T) => void,
  key?: string,
) {
  const select = h(
    "select",
    { dataset: key ? { key } : undefined, onchange: () => onChange(select.value as T) },
    options.map((o) => h("option", { value: o.id, selected: o.id === value }, o.title)),
  );
  return h("label", { class: "field" }, h("span", null, label), select);
}

export function checkField(label: string, value: boolean, onChange: (v: boolean) => void, key?: string) {
  const input = h("input", { type: "checkbox", checked: value, dataset: key ? { key } : undefined, onchange: () => onChange(input.checked) });
  return h("label", { class: "check" }, input, h("span", null, label));
}

export function button(label: string, onClick: () => void, cls = "", title = "") {
  return h("button", { type: "button", class: cls, title: title || undefined, onclick: onClick }, label);
}

export function fileButton(label: string, accept: string, onFile: (file: File) => void, cls = "") {
  const input = h("input", {
    type: "file",
    accept,
    style: "display:none",
    onchange: () => {
      const file = input.files?.[0];
      if (file) onFile(file);
      input.value = "";
    },
  });
  return h("label", { class: `btn ${cls}` }, label, input);
}

export function section(title: string, ...children: Child[]) {
  return h("section", { class: "panel-section" }, h("h3", null, title), ...children);
}

/** Re-renders a container while keeping keyboard focus on the field with the same data-key. */
export function rerender(container: HTMLElement, content: Node[]) {
  const active = document.activeElement as HTMLElement | null;
  const key = active && container.contains(active) ? active.dataset.key : undefined;
  const scroll = container.scrollTop;
  container.replaceChildren(...content);
  container.scrollTop = scroll;
  if (key) {
    const next = container.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    next?.focus();
  }
}

let toastTimer = 0;

export function toast(message: string, kind: "info" | "error" = "info") {
  let el = document.getElementById("toast");
  if (!el) {
    el = h("div", { id: "toast" });
    document.body.append(el);
  }
  el.textContent = message;
  el.className = `show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove("show"), 3000);
}
