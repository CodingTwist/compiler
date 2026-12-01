/**
 * Compiles Spyglass `McdocType` JSON into a TypeScript type (what an author writes) and a
 * runtime shape (how `ir/lower/schema` turns that into JSON per version).
 *
 *   const c = createCompiler(symbols, { domains });
 *   const { ts, shape } = c.compile(symbols.dispatchers["minecraft:loot_function"].set_name);
 *   c.named   // every named mcdoc type the compiled ones reach, as { ts, shape, docs }
 *
 * Gates are trimmed to helix's oldest supported version. An mcdoc construct it doesn't know
 * throws, so nothing is silently left untyped.
 */
import { camel, trim } from "./mcdoc.mjs";
import { conceptFor } from "./nbt-concepts.mjs";

const attr = (t, name) => (t?.attributes ?? []).find((a) => a.name === name);
const litValue = (v) => (v?.kind === "literal" ? v.value.value : undefined);

/** A type's `since`/`until` gates, trimmed; null when no supported version has it. */
export function gatesOf(t) {
  return trim({
    since: litValue(attr(t, "since")?.value),
    until: litValue(attr(t, "until")?.value),
  });
}

const NUMERIC = new Set(["byte", "short", "int", "long", "float", "double"]);
const ARRAYS = { byte_array: "B", int_array: "I", long_array: "L" };
const paren = (ts) => (/[|&]/.test(ts) ? `(${ts})` : ts);
const uniq = (xs) => [...new Set(xs)];

/**
 * `domains` maps an mcdoc path to a helix type and shape kind, ending the walk there:
 * `{ "::java::util::text::Text": { ts: "TextLike", shape: { k: "text" } } }`.
 * `spreads` maps a spread struct's path to the fields it becomes instead.
 */
export function createCompiler(
  { types, dispatchers },
  { domains = {}, spreads = {}, reserved = new Set() } = {},
) {
  /** path -> { name, ts, shape, docs } for named mcdoc types, filled lazily. */
  const named = new Map();
  const names = new Set(reserved);
  const gateVersions = new Set();
  const note = (g) => {
    for (const v of [g?.since, g?.until, g?.was?.until])
      if (v) gateVersions.add(v);
  };

  function nameFor(path) {
    const parts = path.split("::").filter(Boolean);
    let name = parts.at(-1);
    for (let i = parts.length - 2; names.has(name) && i >= 0; i--)
      name = pascal(parts[i]) + name;
    if (names.has(name)) throw new Error(`mcdoc-ts: can't name ${path}`);
    names.add(name);
    return name;
  }

  /** A named type, compiled once; recursion reaches it through its name. */
  function ref(path) {
    if (domains[path]) return domains[path];
    let entry = named.get(path);
    if (!entry) {
      const def = types[path];
      if (!def) throw new Error(`mcdoc-ts: no type ${path}`);
      entry = { name: nameFor(path), path };
      named.set(path, entry);
      try {
        const c = compile(def, new Map());
        Object.assign(entry, { ts: c.ts, shape: c.shape });
      } catch (e) {
        e.message += `\n  in ${path}`;
        throw e;
      }
    }
    return { ts: entry.name, shape: { k: "ref", n: entry.name } };
  }

  /** `{ ts, shape }` for any mcdoc type; `env` binds template parameters. */
  function compile(t, env) {
    switch (t.kind) {
      case "reference":
        if (env.has(t.path)) return env.get(t.path);
        return ref(t.path);
      case "boolean":
        return { ts: "boolean", shape: { k: "bool" } };
      case "string":
        return stringType(t);
      case "literal":
        return {
          ts: JSON.stringify(t.value.value),
          shape:
            typeof t.value.value === "string"
              ? { k: "lit", v: [t.value.value] }
              : { k: typeof t.value.value === "boolean" ? "bool" : "num" },
        };
      case "enum": {
        const values = t.values.filter((v) => gatesOf(v)).map((v) => v.value);
        const isNum = values.some((v) => typeof v === "number");
        return {
          ts: values.map((v) => JSON.stringify(v)).join(" | ") || "never",
          shape: isNum ? { k: "num" } : { k: "lit", v: values },
        };
      }
      case "list": {
        const item = compile(t.item, env);
        return {
          ts: `readonly ${paren(item.ts)}[]`,
          shape: { k: "list", of: item.shape },
        };
      }
      case "tuple": {
        const items = t.items.map((x) => compile(x, env));
        return {
          ts: `readonly [${items.map((x) => x.ts).join(", ")}]`,
          shape: { k: "list", of: { k: "any" } },
        };
      }
      case "union":
        return union(t, env);
      case "struct":
        return struct(t, env);
      case "template":
        return compile(t.child, env);
      case "concrete": {
        const tpl =
          t.child.kind === "reference" ? types[t.child.path] : t.child;
        if (tpl?.kind !== "template")
          throw new Error(`mcdoc-ts: concrete of non-template ${t.child.path}`);
        const bound = new Map(env);
        tpl.typeParams.forEach((p, i) =>
          bound.set(p.path, compile(t.typeArgs[i], env)),
        );
        return compile(tpl.child, bound);
      }
      case "dispatcher":
        return dispatcherType(t, env);
      case "indexed":
      case "any":
        return { ts: "unknown", shape: { k: "any" } };
      default:
        if (NUMERIC.has(t.kind)) return { ts: "number", shape: { k: "num" } };
        if (t.kind in ARRAYS)
          return {
            ts: "readonly number[]",
            shape: { k: "arr", t: ARRAYS[t.kind] },
          };
        throw new Error(`mcdoc-ts: no mapping for kind ${t.kind}`);
    }
  }

  function stringType(t) {
    const id = attr(t, "id");
    if (id) {
      const v = id.value;
      const registry =
        v?.kind === "literal"
          ? v.value.value
          : v?.kind === "tree"
            ? litValue(v.values.registry)
            : undefined;
      const concept =
        registry && conceptFor(`#[id="${registry}"] string`, "string", "")?.ts;
      return {
        ts: concept ? `string | ${concept}` : "string",
        shape: registry ? { k: "id", r: registry } : { k: "id" },
      };
    }
    // Text written as a JSON string, as components held it before 1.21.5.
    if (attr(t, "text_component"))
      return { ts: "TextLike", shape: { k: "textString" } };
    if (attr(t, "nbt_path"))
      return { ts: "string | NbtPath", shape: { k: "path" } };
    if (attr(t, "nbt"))
      return { ts: "string | NbtInput", shape: { k: "snbt" } };
    return { ts: "string", shape: { k: "str" } };
  }

  function union(t, env) {
    const arms = [];
    for (const m of t.members) {
      const g = gatesOf(m);
      if (!g) continue;
      note(g);
      const c = compile(m, env);
      // A nested ungated union's arms join this one.
      if (c.shape.k === "union" && !g.since && !g.until)
        arms.push(...c.shape.a.map((a, i) => ({ ...a, ts: c.armTs[i] })));
      else arms.push({ s: c.shape, ts: c.ts, ...g });
    }
    if (!arms.length)
      throw new Error("mcdoc-ts: union with no supported member");
    const ts = uniq(arms.map((a) => a.ts)).join(" | ");
    if (arms.length === 1 && !arms[0].since && !arms[0].until)
      return { ts, shape: arms[0].s };
    return {
      ts,
      shape: { k: "union", a: arms.map(({ ts: _, ...a }) => a) },
      armTs: arms.map((a) => a.ts),
    };
  }

  /** A dispatcher used as a value: a static member, or (keyed on data) any. */
  function dispatcherType(t, env) {
    const idx = t.parallelIndices?.[0];
    if (idx?.kind === "static") {
      const d = dispatchers[t.registry];
      // An empty `%fallback` falls back to `%unknown`.
      const member =
        d?.[idx.value] ??
        (idx.value === "%fallback" ? d?.["%unknown"] : undefined);
      if (!member) throw new Error(`mcdoc-ts: no ${t.registry}[${idx.value}]`);
      return compile(member, env);
    }
    return { ts: "unknown", shape: { k: "any" } };
  }

  /** A struct's fields, with spreads merged in and renames joined. */
  function fieldsOf(t, env, outer = {}) {
    const out = { fields: [], rest: [], dispatch: undefined };
    for (const f of t.fields) {
      const g = gatesOf(f);
      if (!g) continue;
      const gate = {
        since: g.since ?? outer.since,
        until: g.until ?? outer.until,
      };
      if (f.kind === "pair") {
        if (typeof f.key !== "string") {
          out.rest.push({ key: compile(f.key, env), of: compile(f.type, env) });
          continue;
        }
        const c = compile(f.type, env);
        out.fields.push({
          name: camel(f.key),
          key: f.key,
          o: !!f.optional,
          s: c.shape,
          ts: c.ts,
          docs: f.desc,
          ...clean(gate),
        });
        continue;
      }
      // A spread: a struct merged in, or a dispatcher keyed on a sibling field.
      const st = f.type;
      if (st.kind === "reference" && spreads[st.path]) {
        out.fields.push(
          ...spreads[st.path].map((x) => ({ ...x, ...clean(gate) })),
        );
        continue;
      }
      if (st.kind === "dispatcher") {
        const idx = st.parallelIndices?.[0];
        if (
          idx?.kind !== "dynamic" ||
          idx.accessor.length !== 1 ||
          typeof idx.accessor[0] !== "string"
        )
          throw new Error(`mcdoc-ts: unsupported spread of ${st.registry}`);
        if (out.dispatch)
          throw new Error("mcdoc-ts: two dispatches in one struct");
        out.dispatch = { key: idx.accessor[0], registry: st.registry };
        continue;
      }
      const inner = resolveStruct(st, env);
      const sub = fieldsOf(inner.t, inner.env, gate);
      out.fields.push(...sub.fields);
      out.rest.push(...sub.rest);
      if (sub.dispatch) {
        if (out.dispatch)
          throw new Error("mcdoc-ts: two dispatches in one struct");
        out.dispatch = sub.dispatch;
      }
    }
    out.fields = joinRenames(out.fields);
    out.fields.forEach(note);
    return out;
  }

  /** The struct a spread or dispatch member stands for, through references and generics. */
  function resolveStruct(t, env) {
    if (t.kind === "struct") return { t, env };
    if (t.kind === "reference") {
      if (env.has(t.path))
        throw new Error(`mcdoc-ts: spread of a type parameter`);
      const def = types[t.path];
      if (!def) throw new Error(`mcdoc-ts: no type ${t.path}`);
      return resolveStruct(def, new Map());
    }
    if (t.kind === "template") return resolveStruct(t.child, env);
    if (t.kind === "concrete") {
      const tpl = t.child.kind === "reference" ? types[t.child.path] : t.child;
      const bound = new Map(env);
      tpl.typeParams.forEach((p, i) =>
        bound.set(p.path, compile(t.typeArgs[i], env)),
      );
      return resolveStruct(tpl.child, bound);
    }
    throw new Error(`mcdoc-ts: can't spread a ${t.kind}`);
  }

  function struct(t, env) {
    const { fields, rest, dispatch } = fieldsOf(t, env);
    const restShape = rest.length
      ? {
          key: rest[0].key.shape,
          of: rest.length > 1 ? { k: "any" } : rest[0].of.shape,
        }
      : undefined;
    const restTs = rest.length
      ? `{ readonly [key: string]: ${uniq(rest.map((r) => r.of.ts)).join(" | ")} }`
      : "";
    const baseTs =
      [fieldsTs(fields), restTs].filter(Boolean).join(" & ") || "{}";
    if (!dispatch) {
      const shape = { k: "struct", f: fields.map(fieldShape) };
      if (restShape) shape.rest = restShape;
      return { ts: baseTs, shape };
    }
    // The key stays a base field (its gates apply); each case adds its own fields.
    const keyField = fields.find((f) => f.key === dispatch.key);
    const cases = {};
    const caseTs = [];
    for (const [id, member] of Object.entries(
      dispatchers[dispatch.registry] ?? {},
    )) {
      // `%unknown` is any other id; an empty union is "no such case".
      if (
        id === "%unknown" ||
        (member.kind === "union" && !member.members.length)
      )
        continue;
      const g = gatesOf(member);
      if (!g) continue;
      note(g);
      const inner = resolveStruct(member, env);
      const sub = fieldsOf(inner.t, inner.env);
      // `%none` is the case used when the key is left out.
      cases[id] = { f: sub.fields.map(fieldShape), ...clean(g) };
      if (id === "%none") continue;
      const key = `${dispatch.key}${keyField?.o ? "?" : ""}: ${JSON.stringify(id)} | ${JSON.stringify(`minecraft:${id}`)}`;
      caseTs.push(`({ ${key} } & ${fieldsTs(sub.fields) || "{}"})`);
    }
    const shape = {
      k: "dispatch",
      key: dispatch.key,
      f: fields.map(fieldShape),
      c: cases,
    };
    if (restShape) shape.rest = restShape;
    return {
      ts: `(${caseTs.join(" | ")})${baseTs === "{}" ? "" : ` & ${baseTs}`}`,
      shape,
    };
  }

  return { compile, fieldsOf, resolveStruct, named, gateVersions, note };
}

/** A field's runtime shape: everything but its TS type and docs. */
export function fieldShape(f) {
  const out = { n: f.name, k: f.key, s: f.s };
  if (f.o) out.o = true;
  for (const g of ["since", "until", "was"]) if (f[g]) out[g] = f[g];
  return out;
}

/** Fields as a TS object type, with docs. */
export function fieldsTs(fields, indent = "") {
  if (!fields.length) return "";
  const lines = fields.map((f) => {
    const gate = [f.since && `${f.since}+`, f.until && `before ${f.until}`]
      .filter(Boolean)
      .join(", ");
    const docs = [f.docs, gate && `(${gate}.)`].filter(Boolean).join(" ");
    const doc = docs
      ? `${indent}  /** ${docs.replace(/\s*\n\s*/g, " ").replace(/\*\//g, "* /")} */\n`
      : "";
    return `${doc}${indent}  readonly ${f.name}${f.o ? "?" : ""}: ${f.ts};`;
  });
  return `{\n${lines.join("\n")}\n${indent}}`;
}

/**
 * Joins a field that ends at a version with the one that starts there: a renamed key keeps
 * its old name in `was`, and a changed type becomes a union whose arms are gated.
 */
function joinRenames(fields) {
  const out = [];
  for (const f of fields) {
    const starts = (p) => p.until && p.until === f.since;
    const prior =
      out.find((p) => starts(p) && p.key === f.key) ??
      (out.filter(starts).length === 1 &&
      fields.filter((x) => x.since === f.since).length === 1
        ? out.find(starts)
        : undefined);
    if (!prior) {
      out.push(f);
      continue;
    }
    const same = JSON.stringify(prior.s) === JSON.stringify(f.s);
    const at = f.since;
    const oldKey = prior.key;
    Object.assign(prior, {
      name: f.name,
      key: f.key,
      o: prior.o || f.o,
      s: same
        ? f.s
        : {
            k: "union",
            a: [
              { s: prior.s, until: at },
              { s: f.s, since: at },
            ],
          },
      ts: same ? f.ts : uniq([prior.ts, f.ts]).join(" | "),
      docs: f.docs ?? prior.docs,
      until: f.until,
    });
    // ponytail: a key renamed twice keeps only its latest old name.
    if (oldKey !== f.key) prior.was = { key: oldKey, until: at };
    if (!prior.until) delete prior.until;
  }
  return out;
}

const clean = (g) =>
  Object.fromEntries(Object.entries(g).filter(([, x]) => x !== undefined));
const pascal = (s) => s.replace(/(^|_)(\w)/g, (_, __, c) => c.toUpperCase());
