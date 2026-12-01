// Client-only Monaco bootstrap for the playground. Imported dynamically from the
// Vue component's onMounted so its `?worker` imports and browser globals never
// run during SSR. Configures the editor workers, feeds helix's bundled `.d.ts`
// as extra libs (real autocomplete/hover on the helix API), and points bare
// `helix` / `helix/browser` specifiers at those declarations.
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";

let configured = false;

async function loadHelixTypes(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const res = await fetch(`${base}helix-types.json`);
  if (!res.ok) return; // types are a nicety; editing still works without them
  const types = (await res.json()) as Record<string, string>;
  const ts = monaco.languages.typescript.typescriptDefaults;
  for (const [rel, content] of Object.entries(types)) {
    ts.addExtraLib(content, `file:///node_modules/helix/dist/${rel}`);
  }
}

/** Configure Monaco once (workers, TS options, helix types) and return the namespace. */
export async function setupMonaco(): Promise<typeof monaco> {
  if (configured) return monaco;
  configured = true;

  self.MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      if (label === "typescript" || label === "javascript")
        return new tsWorker();
      return new editorWorker();
    },
  };

  const ts = monaco.languages.typescript.typescriptDefaults;
  ts.setCompilerOptions({
    target: monaco.languages.typescript.ScriptTarget.ES2020,
    module: monaco.languages.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    baseUrl: "file:///",
    paths: {
      "@helix-mc/helix": ["node_modules/helix/dist/index.d.ts"],
      "@helix-mc/helix/browser": ["node_modules/helix/dist/browser.d.ts"],
    },
    allowNonTsExtensions: true,
    strict: false,
    noEmit: true,
  });
  // The playground injects helix's exports rather than resolving real modules,
  // and never emits, so the "import path can't be resolved for output" style
  // diagnostics are noise here.
  ts.setDiagnosticsOptions({ diagnosticCodesToIgnore: [2307, 1208] });

  registerMcfunction();
  defineThemes();
  await loadHelixTypes();
  return monaco;
}

const COMMANDS =
  "advancement attribute bossbar clear clone damage data datapack defaultgamemode difficulty effect enchant execute experience fill fillbiome forceload function gamemode gamerule give item kill loot particle place playsound random recipe return ride rotate say schedule scoreboard setblock spawnpoint spreadplayers stopsound summon tag team teleport tell tellraw tick time title tp trigger weather worldborder xp".split(
    " ",
  );

/** Minimal mcfunction highlighting for the output pane. */
function registerMcfunction(): void {
  monaco.languages.register({ id: "mcfunction" });
  monaco.languages.setMonarchTokensProvider("mcfunction", {
    commands: COMMANDS,
    subcommands: [
      "run",
      "as",
      "at",
      "if",
      "unless",
      "store",
      "positioned",
      "rotated",
      "facing",
      "anchored",
      "align",
      "in",
      "on",
      "summon",
      "matches",
      "result",
      "success",
    ],
    tokenizer: {
      root: [
        [/#?[a-z0-9_.-]+:[a-z0-9_./-]+/, "type"],
        [/#(\s.*)?$/, "comment"],
        [/\$\([\w.]+\)/, "variable"],
        [/@[aenprs]\b/, "variable"],
        [/"([^"\\]|\\.)*"/, "string"],
        [/'([^'\\]|\\.)*'/, "string"],
        [/[~^]-?[\d.]*/, "number"],
        [/-?\d+(\.\d+)?[bsldf]?\b/, "number"],
        [
          /[a-z_]+/,
          {
            cases: {
              "@commands": "keyword",
              "@subcommands": "keyword.control",
              "@default": "",
            },
          },
        ],
      ],
    },
  } as any);
}

/** Themes whose backgrounds match VitePress's light and dark palettes. */
function defineThemes(): void {
  monaco.editor.defineTheme("helix-light", {
    base: "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#ffffff",
      "editorGutter.background": "#ffffff",
    },
  });
  monaco.editor.defineTheme("helix-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#1b1b1f",
      "editorGutter.background": "#1b1b1f",
    },
  });
}
