/** Viewer script: the keyframe editor's gizmo, picking and keyboard input. */
export const EDITOR = `// ---- keyframe editor: a draft gesture, played through the same replay as the real ones ----
let draft = null;
const gizmo = new TransformControls(camera, renderer.domElement);
gizmo.addEventListener("dragging-changed", (event) => (controls.enabled = !event.value));
scene.add(gizmo.getHelper());
const handle = new THREE.Group();
rig.add(handle);

// Mirrors raise() in mob.ts: orbit the translation about the pivot, compose q (then tilt) onto left.
function raise(rest, pivot, step, tilt) {
  const turn = new THREE.Quaternion(...step), pivotPoint = new THREE.Vector3(...pivot);
  const translation = new THREE.Vector3(...(rest.translation ?? [0, 0, 0])).sub(pivotPoint).applyQuaternion(turn).add(pivotPoint);
  const left = turn.clone();
  if (tilt) left.multiply(new THREE.Quaternion(...tilt));
  left.multiply(new THREE.Quaternion(...(rest.leftRotation ?? [0, 0, 0, 1])));
  return { ...rest, translation: translation.toArray(), leftRotation: left.toArray() };
}
// Mirrors poseSchedule() in mob.ts.
function draftGesture() {
  const tickEvery = DATA.tickEvery, stepCount = draft.steps.length, hold = Math.max(0, draft.rise - 1), linger = draft.linger;
  const sched = [
    { poll: 0, orientation: draft.steps[0], duration: draft.rise },
    ...draft.steps.slice(1).map((orientation, step) => ({ poll: hold + step + 1, orientation, duration: tickEvery })),
    { poll: stepCount > 1 || linger ? hold + stepCount + linger : 1, orientation: null, duration: draft.fall },
  ];
  return {
    name: draft.name, pivot: draft.pivot,
    writes: sched.map((write) => ({
      tick: write.poll * tickEvery, duration: write.duration,
      poses: Object.fromEntries(draft.members.map((i) => [i, write.orientation ? raise(DATA.members[i].transform, draft.pivot, write.orientation, draft.tilt) : DATA.members[i].transform])),
    })),
  };
}
function keyPose(step) {
  const write = gesture.writes[step];
  return rest.map((restPose, i) => (write.poses[i] ? toPose(write.poses[i]) : restPose));
}
function selectKey(step) {
  editing = draft ? step : null;
  if (editing === null) return gizmo.detach(), renderKeys();
  playing = false; $("play").textContent = "play";
  handle.position.set(...draft.pivot);
  handle.quaternion.identity();
  gizmo.attach(handle);
  renderKeys();
}
// The handle sits at identity inside the rig, so the gizmo's local axes are the rig's own
// (they turn with the mob's yaw). Each drag is a delta laid on top of the step it started from.
gizmo.setSpace("local");
let dragFrom = null;
gizmo.addEventListener("mouseDown", () => (dragFrom = new THREE.Quaternion(...draft.steps[editing])));
gizmo.addEventListener("mouseUp", () => { dragFrom = null; handle.quaternion.identity(); });
gizmo.addEventListener("objectChange", () => {
  if (!dragFrom) return;
  if (gizmo.mode === "rotate") draft.steps[editing] = handle.quaternion.clone().multiply(dragFrom).toArray();
  else draft.pivot = handle.position.toArray();
  refresh();
});
const setMode = (mode) => { gizmo.setMode(mode); $("mode").value = mode; };

// Click a member to pose it: starts a draft if there isn't one, and moves it with the rest.
const ray = new THREE.Raycaster();
let downAt = null;
renderer.domElement.addEventListener("pointerdown", (event) => (downAt = gizmo.axis ? null : [event.clientX, event.clientY]));
renderer.domElement.addEventListener("pointerup", (event) => {
  if (!downAt || Math.hypot(event.clientX - downAt[0], event.clientY - downAt[1]) > 4) return;
  ray.setFromCamera(new THREE.Vector2((event.clientX / innerWidth) * 2 - 1, -(event.clientY / innerHeight) * 2 + 1), camera);
  const hit = ray.intersectObjects(nodes, true)[0];
  if (!hit) return;
  const i = nodes.indexOf(hit.object.parent);
  $("editor").open = true;
  if (!draft) return startDraft(null, i);
  const box = $("dmembers").querySelector('[data-i="' + i + '"]');
  if (!box.checked) { box.checked = true; box.onchange(); }
  if (editing === null) selectKey(0);
});
addEventListener("keydown", (event) => {
  if (!draft || event.target.closest("input, textarea, select")) return;
  if (event.key === "r") setMode("rotate");
  else if (event.key === "g") setMode("translate");
  else if (event.key === "Escape") selectKey(null);
});
const applySnap = () => {
  const on = $("snap").checked;
  gizmo.setRotationSnap(on ? Math.PI / 12 : null);
  gizmo.setTranslationSnap(on ? 1 / 16 : null);
};
$("snap").onchange = applySnap; applySnap();
setMode("rotate");
$("mode").onchange = (event) => setMode(event.target.value);

`;
