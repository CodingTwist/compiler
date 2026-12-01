<script setup lang="ts">
import {
  ref,
  shallowRef,
  onMounted,
  onBeforeUnmount,
  computed,
  watch,
} from "vue";
import { useData } from "vitepress";
import type { compile as CompileFn } from "../playground/run";
import { VERSIONS, LATEST, versionLabel } from "../playground/versions";
import { ENTRY } from "../playground/bundle.mjs";
import { zipFiles } from "../playground/zip";

// `files` (name to source) wins over `code`, which is just a main.ts.
const props = withDefaults(
  defineProps<{
    code?: string;
    files?: Record<string, string>;
    height?: string;
  }>(),
  { code: "", height: "640px" },
);

const { isDark } = useData();

const editorEl = ref<HTMLElement | null>(null);
const outputEl = ref<HTMLElement | null>(null);
const bodyEl = ref<HTMLElement | null>(null);
const ready = ref(false);
const pending = ref(false);
const files = shallowRef<[string, string][]>([]);
const activePath = ref("");
const error = ref<string | null>(null);
const version = ref<string>(LATEST);
const wrap = ref(true);
const flash = ref("");

// helix's build-time optimizer passes, all on by default.
const OPTIMIZE = [
  ["inline", "Fold one-command private functions into callers"],
  ["unroll", "Write fixed-count loops out in place when the copies are small"],
  [
    "group",
    "Merge separate lines sharing an execute prefix into one call (a loop body is always one function)",
  ],
  ["reorderForks", "Let grouping run forked prefixes whole per entity"],
  ["inferTypes", "Add type= to selectors whose tags fit one entity type"],
  ["internReads", "Intern /compute score reads used more than once"],
  ["dedupe", "Merge private functions with identical bodies into one file"],
  [
    "splitChains",
    "Search long if/elif chains on one score by range instead of line by line",
  ],
] as const;
const optimize = ref<Record<string, boolean>>(
  Object.fromEntries(OPTIMIZE.map(([k]) => [k, true])),
);
const comments = ref(false);
const offCount = computed(
  () => Object.values(optimize.value).filter((v) => !v).length,
);
watch([optimize, comments], () => scheduleCompile(), { deep: true });

// Editor share of the width, in percent; clamped so neither pane drags shut.
const split = ref(50);
const bodyStyle = computed(() => ({
  gridTemplateColumns: `${split.value}% 6px 1fr`,
}));

function startDrag(e: PointerEvent) {
  e.preventDefault();
  const body = bodyEl.value;
  if (!body) return;
  const move = (ev: PointerEvent) => {
    const rect = body.getBoundingClientRect();
    split.value = Math.min(
      75,
      Math.max(25, ((ev.clientX - rect.left) / rect.width) * 100),
    );
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.body.style.userSelect = "";
  };
  document.body.style.userSelect = "none";
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

let editor: any = null;
let output: any = null;
let monacoNs: any = null;
let compileFn: CompileFn | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let initial: Record<string, string> = {};

// One Monaco model per input file, so TypeScript resolves imports between them.
const models = new Map<string, any>();
const names = ref<string[]>([]);
const current = ref(ENTRY);
const renaming = ref<string | null>(null);

/** Focuses and selects an input when it appears, for renaming. */
const vFocus = { mounted: (el: HTMLInputElement) => (el.focus(), el.select()) };

const sources = () =>
  Object.fromEntries([...models].map(([n, m]) => [n, m.getValue()]));

/** A file name that's safe as a model URI and an import path: `a/b.ts`. */
const validName = (n: string) => /^[\w-]+(\/[\w-]+)*\.ts$/.test(n);

function addModel(name: string, text: string) {
  const model = monacoNs.editor.createModel(
    text,
    "typescript",
    monacoNs.Uri.parse(`file:///${name}`),
  );
  model.onDidChangeContent(scheduleCompile);
  models.set(name, model);
}

function loadFiles(files: Record<string, string>) {
  for (const m of models.values()) m.dispose();
  models.clear();
  if (!(ENTRY in files)) files = { [ENTRY]: "", ...files };
  // main.ts first, the rest as given.
  for (const n of [ENTRY, ...Object.keys(files).filter((n) => n !== ENTRY)])
    addModel(n, files[n]);
  names.value = [...models.keys()];
  open(ENTRY);
}

function open(name: string) {
  current.value = name;
  editor?.setModel(models.get(name));
}

function addFile() {
  let i = 1;
  while (models.has(`file${i}.ts`)) i++;
  const name = `file${i}.ts`;
  addModel(name, "");
  names.value = [...models.keys()];
  open(name);
  renaming.value = name;
}

function renameFile(from: string, to: string) {
  renaming.value = null;
  to = to.trim();
  if (!to.endsWith(".ts")) to += ".ts";
  if (to === from || from === ENTRY) return;
  if (!validName(to) || models.has(to)) return say(`can't name it ${to}`);
  const old = models.get(from);
  addModel(to, old.getValue());
  models.delete(from);
  old.dispose();
  names.value = names.value.map((n) => (n === from ? to : n));
  open(to);
  scheduleCompile();
}

function removeFile(name: string) {
  if (name === ENTRY) return;
  models.get(name)?.dispose();
  models.delete(name);
  names.value = names.value.filter((n) => n !== name);
  if (current.value === name) open(ENTRY);
  scheduleCompile();
}

/** Output files grouped by folder, in emit order. */
const groups = computed(() => {
  const map = new Map<string, { path: string; name: string }[]>();
  for (const [path] of files.value) {
    const cut = path.lastIndexOf("/");
    const dir = cut < 0 ? "" : path.slice(0, cut);
    if (!map.has(dir)) map.set(dir, []);
    map.get(dir)!.push({ path, name: path.slice(cut + 1) });
  }
  return [...map];
});

const activeContent = computed(
  () => files.value.find(([p]) => p === activePath.value)?.[1] ?? "",
);

const status = computed(() => {
  if (!ready.value) return { kind: "idle", text: "loading" };
  if (pending.value) return { kind: "busy", text: "compiling" };
  if (error.value) return { kind: "err", text: "error" };
  return { kind: "ok", text: `${files.value.length} files` };
});

function scheduleCompile() {
  pending.value = true;
  if (timer) clearTimeout(timer);
  timer = setTimeout(run, 300);
}

async function run() {
  if (!compileFn || !editor) return;
  // Only unchecked passes are sent, so a pass the code itself turns off stays off.
  const off = Object.fromEntries(
    Object.entries(optimize.value).filter(([, on]) => !on),
  );
  const result = await compileFn(sources(), {
    optimize: off,
    comments: comments.value,
  });
  pending.value = false;
  if (result.ok) {
    error.value = null;
    files.value = result.files;
    if (!result.files.some(([p]) => p === activePath.value)) {
      // Prefer the first function file over pack.mcmeta.
      const first =
        result.files.find(([p]) => p.endsWith(".mcfunction")) ??
        result.files[0];
      activePath.value = first?.[0] ?? "";
    }
  } else {
    // Keep the last good output visible under the error.
    error.value = result.error;
  }
}

// The version is a value in the code, so switching rewrites the identifier in every file.
function changeVersion(next: string) {
  version.value = next;
  for (const m of models.values()) {
    let src = m.getValue();
    for (const v of VERSIONS)
      src = src.replace(new RegExp(`\\b${v}\\b`, "g"), next);
    if (src !== m.getValue()) m.setValue(src);
  }
}

function reset() {
  if (monacoNs) loadFiles({ ...initial });
}

let encodeShare: ((files: Record<string, string>) => string) | null = null;

function say(msg: string) {
  flash.value = msg;
  setTimeout(() => (flash.value = ""), 1600);
}

async function share() {
  if (!encodeShare) return;
  const url = `${location.origin}${location.pathname}#${encodeShare(sources())}`;
  history.replaceState(null, "", url);
  try {
    await navigator.clipboard.writeText(url);
    say("link copied");
  } catch {
    say("link in address bar");
  }
}

function download() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(zipFiles(files.value));
  a.download = "datapack.zip";
  a.click();
  URL.revokeObjectURL(a.href);
}

async function copyFile() {
  try {
    await navigator.clipboard.writeText(activeContent.value);
    say("copied");
  } catch {}
}

const theme = () => (isDark.value ? "helix-dark" : "helix-light");
watch(isDark, () => monacoNs?.editor.setTheme(theme()));
watch(wrap, (on) => output?.updateOptions({ wordWrap: on ? "on" : "off" }));

/** An input file and 1-based line that an output line came from. */
type Loc = { file: string; line: number };

// Input location behind each shown output line, from the stripped debug comments.
let srcLines: (Loc | undefined)[] = [];
let labels: any = null;

/** Splits `# <file>.ts:<n>` comments out of a file: the text to show and each line's source. */
function stripComments(text: string) {
  const shown: string[] = [];
  const src: (Loc | undefined)[] = [];
  const firsts: number[] = [];
  let cur: Loc | undefined;
  for (const line of text.split("\n")) {
    const m = /^# ([\w/-]+\.ts):(\d+)$/.exec(line);
    if (m) {
      cur = { file: m[1], line: Number(m[2]) };
      firsts.push(shown.length);
      continue;
    }
    shown.push(line);
    src.push(cur);
  }
  return { text: shown.join("\n"), src, firsts };
}

/** `line 4` in a one-file program, else `items.ts:4`. */
const label = (l: Loc) =>
  names.value.length > 1 ? `${l.file}:${l.line}` : `line ${l.line}`;

watch([activePath, activeContent], () => {
  if (!output || !monacoNs) return;
  const lang =
    activePath.value.endsWith(".json") || activePath.value.endsWith(".mcmeta")
      ? "json"
      : "mcfunction";
  monacoNs.editor.setModelLanguage(output.getModel(), lang);
  const { text, src, firsts } = stripComments(activeContent.value);
  srcLines = src;
  output.setValue(text);
  // Label only the first line of each run, like the comments did.
  const model = output.getModel();
  labels?.set(
    firsts
      .filter((i) => i < src.length)
      .map((i) => ({
        range: new monacoNs.Range(
          i + 1,
          model.getLineMaxColumn(i + 1),
          i + 1,
          model.getLineMaxColumn(i + 1),
        ),
        options: {
          showIfCollapsed: true,
          after: { content: label(src[i]!), inlineClassName: "pg-src-label" },
          hoverMessage: {
            value: `From ${src[i]!.file} line ${src[i]!.line}; click to jump`,
          },
        },
      })),
  );
});

onMounted(async () => {
  const [{ setupMonaco }, runMod, shareMod] = await Promise.all([
    import("../playground/monaco-setup"),
    import("../playground/run"),
    import("../playground/share"),
  ]);
  compileFn = runMod.compile;
  encodeShare = shareMod.encodeShare;
  monacoNs = await setupMonaco();

  // A shared link wins over the page's starter files.
  initial = shareMod.decodeShare(window.location.hash) ??
    props.files ?? { [ENTRY]: props.code };
  const all = Object.values(initial).join("\n");
  const found = VERSIONS.find((v) => new RegExp(`\\b${v}\\b`).test(all));
  if (found) version.value = found;

  const shared = {
    theme: theme(),
    minimap: { enabled: false },
    fontSize: 13,
    lineHeight: 20,
    fontFamily:
      'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
    scrollBeyondLastLine: false,
    automaticLayout: true,
    wordWrap: "on",
    padding: { top: 12, bottom: 12 },
    renderLineHighlight: "none",
    overviewRulerLanes: 0,
    scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
  };
  editor = monacoNs.editor.create(editorEl.value, {
    ...shared,
    model: null,
    tabSize: 2,
  });
  loadFiles({ ...initial });
  output = monacoNs.editor.create(outputEl.value, {
    ...shared,
    value: "",
    language: "mcfunction",
    readOnly: true,
    domReadOnly: true,
    lineNumbersMinChars: 3,
    folding: false,
  });
  labels = output.createDecorationsCollection();
  // Clicking a line that came from a debug comment's run jumps the editor to its source.
  output.onMouseDown((e: any) => {
    const ln = e.target.position?.lineNumber;
    const loc = ln && srcLines[ln - 1];
    if (!loc || !models.has(loc.file)) return;
    open(loc.file);
    const lineNumber = loc.line;
    editor.revealLineInCenter(lineNumber);
    editor.setSelection({
      startLineNumber: lineNumber,
      startColumn: 1,
      endLineNumber: lineNumber,
      endColumn: editor.getModel().getLineMaxColumn(lineNumber),
    });
    editor.focus();
  });
  ready.value = true;
  run();
});

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
  editor?.dispose();
  output?.dispose();
  for (const m of models.values()) m.dispose();
});
</script>

<template>
  <div class="pg" :style="{ '--pg-height': height }">
    <header class="pg-bar">
      <div class="pg-bar-left">
        <span class="pg-title">helix</span>
        <label class="pg-select">
          <span>target</span>
          <select
            :value="version"
            @change="changeVersion(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="v in VERSIONS" :key="v" :value="v">
              {{ versionLabel(v) }}{{ v === LATEST ? " (latest)" : "" }}
            </option>
          </select>
        </label>
        <details class="pg-flags">
          <summary>build{{ offCount || comments ? " •" : "" }}</summary>
          <div class="pg-flags-menu">
            <div class="pg-flags-head">debug</div>
            <label title="Click a comment in the output to jump to its line">
              <input type="checkbox" v-model="comments" />
              <span
                ><code>comments</code
                ><small
                  >Label each command with its source line; click one to jump
                  there</small
                ></span
              >
            </label>
            <div class="pg-flags-head">optimize</div>
            <label v-for="[k, desc] in OPTIMIZE" :key="k" :title="desc">
              <input type="checkbox" v-model="optimize[k]" />
              <span
                ><code>{{ k }}</code
                ><small>{{ desc }}</small></span
              >
            </label>
          </div>
        </details>
        <span class="pg-status" :class="status.kind"
          ><i></i>{{ status.text }}</span
        >
      </div>
      <div class="pg-bar-right">
        <span class="pg-flash" v-if="flash">{{ flash }}</span>
        <button class="pg-btn" @click="reset" :disabled="!ready">Reset</button>
        <button class="pg-btn" @click="download" :disabled="!files.length">
          Download
        </button>
        <button class="pg-btn primary" @click="share" :disabled="!ready">
          Share
        </button>
      </div>
    </header>

    <div class="pg-body" ref="bodyEl" :style="bodyStyle">
      <section class="pg-pane">
        <div class="pg-pane-head pg-tabs">
          <span
            v-for="n in names"
            :key="n"
            class="pg-tab"
            :class="{ active: n === current }"
            :title="
              n === ENTRY
                ? `${n}: must leave a top-level dp`
                : `${n}: double-click to rename`
            "
            @click="open(n)"
            @dblclick="n !== ENTRY && (renaming = n)"
          >
            <input
              v-if="renaming === n"
              class="pg-rename"
              :value="n"
              v-focus
              @keydown.enter="
                renameFile(n, ($event.target as HTMLInputElement).value)
              "
              @keydown.esc="renaming = null"
              @blur="renameFile(n, ($event.target as HTMLInputElement).value)"
            />
            <template v-else>{{ n }}</template>
            <button
              v-if="n !== ENTRY"
              class="pg-tab-x"
              title="Delete file"
              @click.stop="removeFile(n)"
            >
              ×
            </button>
          </span>
          <button
            class="pg-tab-add"
            title="New file"
            @click="addFile"
            :disabled="!ready"
          >
            +
          </button>
        </div>
        <div class="pg-monaco" ref="editorEl">
          <div v-if="!ready" class="pg-loading">loading editor…</div>
        </div>
      </section>

      <div
        class="pg-gutter"
        @pointerdown="startDrag"
        title="Drag to resize"
      ></div>

      <section class="pg-pane pg-out">
        <nav class="pg-files">
          <div v-for="[dir, items] in groups" :key="dir" class="pg-group">
            <div class="pg-dir" :title="dir">
              {{ (dir || "/").replaceAll("/", "/\u200b") }}
            </div>
            <button
              v-for="f in items"
              :key="f.path"
              class="pg-file"
              :class="{ active: f.path === activePath }"
              :title="f.path"
              @click="activePath = f.path"
            >
              {{ f.name }}
            </button>
          </div>
          <div v-if="!files.length" class="pg-empty">no output yet</div>
        </nav>
        <div class="pg-view">
          <div class="pg-pane-head">
            <span class="pg-path">{{ activePath }}</span>
            <span class="pg-head-actions">
              <label class="pg-check"
                ><input type="checkbox" v-model="wrap" /> wrap</label
              >
              <button
                class="pg-link"
                @click="copyFile"
                :disabled="!activeContent"
              >
                copy
              </button>
            </span>
          </div>
          <div class="pg-monaco" ref="outputEl"></div>
          <div v-if="error" class="pg-error">
            <pre>{{ error }}</pre>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.pg {
  display: flex;
  flex-direction: column;
  height: var(--pg-height);
  min-height: 420px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
  background: var(--vp-c-bg);
  box-shadow: var(--vp-shadow-2);
  font-size: 13px;
}

.pg-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 8px 12px;
  background: var(--vp-c-bg-alt);
  border-bottom: 1px solid var(--vp-c-divider);
}
.pg-bar-left,
.pg-bar-right {
  display: flex;
  align-items: center;
  gap: 12px;
}
.pg-title {
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--vp-c-brand-1);
}
.pg-select {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--vp-c-text-2);
}
.pg-select select {
  appearance: auto;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  padding: 3px 6px;
  font-size: 13px;
}
.pg-flags {
  position: relative;
  color: var(--vp-c-text-2);
}
.pg-flags summary {
  cursor: pointer;
  list-style: none;
  padding: 3px 8px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  user-select: none;
}
.pg-flags summary::-webkit-details-marker {
  display: none;
}
.pg-flags summary::after {
  content: " ▾";
  color: var(--vp-c-text-3);
}
.pg-flags[open] summary {
  border-color: var(--vp-c-brand-1);
}
.pg-flags-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 20;
  width: 300px;
  padding: 6px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-elv);
  box-shadow: var(--vp-shadow-3);
}
.pg-flags-head {
  padding: 6px 8px 2px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--vp-c-text-3);
}
.pg-flags-menu label {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.pg-flags-menu label:hover {
  background: var(--vp-c-default-soft);
}
.pg-flags-menu input {
  margin-top: 3px;
}
.pg-flags-menu span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pg-flags-menu code {
  font-size: 12px;
  color: var(--vp-c-text-1);
}
.pg-flags-menu small {
  font-size: 11px;
  line-height: 1.4;
  color: var(--vp-c-text-3);
}
.pg-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--vp-c-text-2);
  font-size: 12px;
}
.pg-status i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--vp-c-text-3);
}
.pg-status.ok i {
  background: var(--vp-c-green-1);
}
.pg-status.busy i {
  background: var(--vp-c-yellow-1);
}
.pg-status.err i {
  background: var(--vp-c-red-1);
}
.pg-status.err {
  color: var(--vp-c-red-1);
}

.pg-flash {
  font-size: 12px;
  color: var(--vp-c-text-2);
}
.pg-btn {
  padding: 4px 12px;
  border-radius: 6px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-weight: 500;
  transition:
    border-color 0.15s,
    background 0.15s;
}
.pg-btn:hover:not(:disabled) {
  border-color: var(--vp-c-brand-1);
}
.pg-btn.primary {
  background: var(--vp-c-brand-3);
  border-color: var(--vp-c-brand-3);
  color: var(--vp-c-white);
}
.pg-btn.primary:hover:not(:disabled) {
  background: var(--vp-c-brand-2);
}
.pg-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.pg-body {
  display: grid;
  flex: 1;
  min-height: 0;
}
.pg-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.pg-pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 32px;
  flex: none;
  padding: 0 12px;
  border-bottom: 1px solid var(--vp-c-divider);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  color: var(--vp-c-text-2);
}
.pg-monaco {
  position: relative;
  flex: 1;
  min-height: 0;
}
.pg-loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--vp-c-text-3);
}

.pg-gutter {
  cursor: col-resize;
  background: var(--vp-c-divider);
  transition: background 0.15s;
}
.pg-gutter:hover {
  background: var(--vp-c-brand-1);
}

.pg-out {
  flex-direction: row;
}
.pg-files {
  flex: none;
  width: 180px;
  overflow-y: auto;
  padding: 8px 0;
  border-right: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-alt);
}
.pg-group + .pg-group {
  margin-top: 8px;
}
.pg-dir {
  padding: 2px 12px;
  font-size: 11px;
  color: var(--vp-c-text-3);
  overflow-wrap: normal;
}
.pg-file {
  display: block;
  width: 100%;
  padding: 3px 12px 3px 20px;
  text-align: left;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  color: var(--vp-c-text-2);
  overflow-wrap: anywhere;
  border-left: 2px solid transparent;
}
.pg-file:hover {
  color: var(--vp-c-text-1);
  background: var(--vp-c-default-soft);
}
.pg-file.active {
  color: var(--vp-c-brand-1);
  border-left-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}
.pg-tabs {
  justify-content: flex-start;
  gap: 0;
  padding: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.pg-tab {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 100%;
  padding: 0 12px;
  border-right: 1px solid var(--vp-c-divider);
  border-bottom: 2px solid transparent;
  white-space: nowrap;
  cursor: pointer;
}
.pg-tab:hover {
  color: var(--vp-c-text-1);
  background: var(--vp-c-default-soft);
}
.pg-tab.active {
  color: var(--vp-c-brand-1);
  border-bottom-color: var(--vp-c-brand-1);
}
.pg-tab-x {
  width: 16px;
  line-height: 16px;
  border-radius: 4px;
  color: var(--vp-c-text-3);
  visibility: hidden;
}
.pg-tab:hover .pg-tab-x,
.pg-tab.active .pg-tab-x {
  visibility: visible;
}
.pg-tab-x:hover {
  color: var(--vp-c-text-1);
  background: var(--vp-c-default-soft);
}
.pg-tab-add {
  flex: none;
  width: 32px;
  height: 100%;
  color: var(--vp-c-text-2);
  font-size: 16px;
}
.pg-tab-add:hover {
  color: var(--vp-c-brand-1);
}
.pg-rename {
  width: 12ch;
  padding: 0 4px;
  border: 1px solid var(--vp-c-brand-1);
  border-radius: 4px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font: inherit;
}
.pg-empty {
  padding: 4px 12px;
  color: var(--vp-c-text-3);
}

.pg-view {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
.pg-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  direction: rtl;
  text-align: left;
}
.pg-head-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
}
.pg-check {
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}
.pg-link {
  color: var(--vp-c-brand-1);
  font-size: 12px;
}
.pg-link:disabled {
  color: var(--vp-c-text-3);
}

.pg-error {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  max-height: 45%;
  overflow: auto;
  padding: 10px 12px;
  background: var(--vp-c-danger-soft);
  border-top: 1px solid var(--vp-c-danger-1);
  backdrop-filter: blur(6px);
}
.pg-error pre {
  margin: 0;
  color: var(--vp-c-danger-1);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 760px) {
  .pg {
    height: auto;
  }
  .pg-body {
    grid-template-columns: 1fr !important;
  }
  .pg-gutter {
    display: none;
  }
  .pg-pane {
    height: 360px;
  }
  .pg-pane:first-child {
    border-bottom: 1px solid var(--vp-c-divider);
  }
  .pg-out {
    flex-direction: column;
  }
  .pg-files {
    width: auto;
    max-height: 120px;
    border-right: 0;
    border-bottom: 1px solid var(--vp-c-divider);
  }
}
.pg :deep(.pg-src-label) {
  margin-left: 2.5ch;
  color: var(--vp-c-text-3);
  font-style: italic;
  cursor: pointer;
}
</style>
