/** Viewer script: replaying a gesture's pose writes and the playback controls. */
export const PLAYBACK = `let gesture = null, tick = 0, playing = true, end = 20, editing = null;
for (const known of DATA.gestures) $("gesture").add(new Option(known.name, known.name));
function pick(name) { setGesture(DATA.gestures.find((known) => known.name === name) ?? null); }
function setGesture(next) {
  gesture = next;
  const last = gesture?.writes.at(-1);
  end = last ? last.tick + last.duration + 10 : 20;
  $("tick").max = end; tick = Math.min(tick, end);
  pivot.visible = !!gesture;
  if (gesture) pivot.position.set(...gesture.pivot);
  $("writes").innerHTML = gesture
    ? "<small>writes (tick → interp): " + gesture.writes.map((write) => write.tick + "→" + write.duration).join(", ") + "</small>"
    : "";
}
$("play").onclick = () => { playing = !playing; selectKey(null); $("play").textContent = playing ? "pause" : "play"; };
$("tick").oninput = (event) => { selectKey(null); tick = +event.target.value; playing = false; $("play").textContent = "play"; };
$("axes").onchange = (event) => (axes.visible = event.target.checked);
const facing = (yaw) => ["south", "west", "north", "east"][Math.round((((yaw % 360) + 360) % 360) / 90) % 4];
$("yaw").oninput = (event) => {
  const yaw = +event.target.value;
  rig.quaternion.setFromEuler(new THREE.Euler(0, -yaw * Math.PI / 180, 0, "YXZ"));
  $("yawOut").textContent = yaw + "° (" + facing(yaw) + ")";
};
if (DATA.gestures.length) { $("gesture").value = DATA.gestures[0].name; }
pick($("gesture").value);

`;
