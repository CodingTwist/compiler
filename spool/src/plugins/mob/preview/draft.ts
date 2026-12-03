/** Viewer script: the draft gesture, its step buttons and the generated `.gesture(...)` source. */
export const DRAFT = `function startDraft(src, member = 0) {
  draft = src
    ? { name: src.name, members: [...src.members], pivot: [...src.pivot], steps: src.steps.map((orientation) => [...orientation]), tilt: src.tilt, rise: src.rise, linger: src.linger, fall: src.fall }
    : { name: "draft", members: [member], pivot: [...DATA.offset], steps: [[0, 0, 0, 1]], tilt: undefined, rise: 0, linger: 0, fall: 4 };
  $("draft").hidden = false;
  $("dname").value = draft.name; $("rise").value = draft.rise; $("linger").value = draft.linger; $("fall").value = draft.fall;
  $("dmembers").innerHTML = DATA.members.map((member, i) =>
    '<label><span>' + i + ": " + member.kind + " " + member.id + '</span><input type="checkbox" data-i="' + i + '"' + (draft.members.includes(i) ? " checked" : "") + "></label>").join("");
  for (const box of $("dmembers").querySelectorAll("input")) box.onchange = () => {
    draft.members = [...$("dmembers").querySelectorAll("input:checked")].map((box) => +box.dataset.i);
    refresh();
  };
  if (![...$("gesture").options].some((option) => option.value === "(draft)")) $("gesture").add(new Option("(draft)", "(draft)"));
  $("gesture").value = "(draft)";
  refresh(); selectKey(0);
}
$("copy").onclick = () => startDraft(gesture && gesture !== draft && DATA.gestures.find((known) => known.name === gesture.name));
$("blank").onclick = () => startDraft(null);
$("gesture").onchange = (event) => (event.target.value === "(draft)" && draft ? refresh() : (selectKey(null), pick(event.target.value)));
$("dname").oninput = (event) => { draft.name = event.target.value; refresh(); };
$("rise").oninput = (event) => { draft.rise = Math.max(0, +event.target.value); refresh(); };
$("linger").oninput = (event) => { draft.linger = Math.max(0, +event.target.value); refresh(); };
$("fall").oninput = (event) => { draft.fall = Math.max(0, +event.target.value); refresh(); };

function renderKeys() {
  if (!draft) return;
  $("keys").innerHTML = "steps: " + draft.steps.map((_, step) => '<button data-k="' + step + '"' + (step === editing ? ' class="sel"' : "") + ">" + step + "</button>").join(" ")
    + ' <button id="addKey">+ step</button> <button id="delKey">− step</button>';
  for (const button of $("keys").querySelectorAll("[data-k]")) button.onclick = () => selectKey(+button.dataset.k);
  $("addKey").onclick = () => { const step = (editing ?? draft.steps.length - 1) + 1; draft.steps.splice(step, 0, [...draft.steps[step - 1]]); refresh(); selectKey(step); };
  $("delKey").onclick = () => { if (draft.steps.length < 2) return; draft.steps.splice(editing ?? draft.steps.length - 1, 1); refresh(); selectKey(Math.min(editing ?? 0, draft.steps.length - 1)); };
}
function refresh() {
  if ($("gesture").value === "(draft)") setGesture(draftGesture());
  $("code").value = gestureSource(draft);
  renderKeys();
}

const num = (value) => +value.toFixed(4);
// A single-axis rotation reads back as quat("x", deg); anything else is a raw [x, y, z, w].
function quatSource(turn) {
  const [x, y, z, qw] = turn, len = Math.hypot(x, y, z);
  if (len < 1e-6) return 'quat("x", 0)';
  const deg = (2 * Math.atan2(len, qw) * 180) / Math.PI;
  for (const [axis, component] of [["x", x], ["y", y], ["z", z]])
    if (Math.abs(Math.abs(component) - len) < 1e-4) return 'quat("' + axis + '", ' + num(Math.sign(component) * (deg > 180 ? deg - 360 : deg)) + ")";
  return "[" + turn.map(num).join(", ") + "]";
}
function gestureSource(spec) {
  const lines = [
    "members: [" + spec.members.join(", ") + "],",
    "pivot: [" + spec.pivot.map((value, i) => num(value - DATA.offset[i])).join(", ") + "],",
    "rotate: " + (spec.steps.length === 1 ? quatSource(spec.steps[0]) : "[\\n    " + spec.steps.map(quatSource).join(",\\n    ") + ",\\n  ]") + ",",
  ];
  if (spec.tilt) lines.push("tilt: [" + spec.tilt.map(num).join(", ") + "],");
  if (spec.rise) lines.push("rise: " + spec.rise + ",");
  if (spec.linger) lines.push("linger: " + spec.linger + ",");
  if (spec.fall !== 4) lines.push("fall: " + spec.fall + ",");
  return '.gesture("' + spec.name + '", {\\n  ' + lines.join("\\n  ") + "\\n  // keep your cooldown / when / onFire\\n})";
}

`;
