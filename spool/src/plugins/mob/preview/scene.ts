/** Viewer script: the three.js scene, compass, rig axes and one mesh per member. */
export const SCENE = `const $ = (id) => document.getElementById(id);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1d1f24);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
camera.position.set(1.5, 1.5, 4);
const controls = new OrbitControls(camera, renderer.domElement);
scene.add(new THREE.GridHelper(8, 8, 0x666666, 0x333333));

function label(text, color, pos, size = 0.35) {
  const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 64;
  const draw = canvas.getContext("2d"); draw.fillStyle = color; draw.font = "bold 40px sans-serif"; draw.textAlign = "center"; draw.fillText(text, 128, 46);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
  sprite.scale.set(size * 4, size, 1); sprite.position.copy(pos); return sprite;
}
// World compass: fixed, the mob turns under it.
for (const [letter, at] of [["N", [0, 0, -4.4]], ["S", [0, 0, 4.4]], ["E", [4.4, 0, 0]], ["W", [-4.4, 0, 0]]]) scene.add(label(letter, "#888", new THREE.Vector3(...at)));

// The display's own frame: the entity's yaw, exactly as DisplayRenderer.calculateOrientation.
const rig = new THREE.Group();
scene.add(rig);
const axes = new THREE.Group();
for (const [dir, color, text] of [[[1, 0, 0], "#f55", "+X left"], [[0, 1, 0], "#5f5", "+Y"], [[0, 0, 1], "#59f", "+Z forward"]]) {
  const axis = new THREE.Vector3(...dir);
  axes.add(new THREE.ArrowHelper(axis, new THREE.Vector3(), 1.5, color, 0.15, 0.08));
  axes.add(label(text, color, axis.clone().multiplyScalar(1.8), 0.25));
}
rig.add(axes);
const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.05), new THREE.MeshBasicMaterial({ color: 0xffdd44, depthTest: false }));
pivot.renderOrder = 1;
rig.add(pivot);

const loader = new THREE.TextureLoader();
function material(id) {
  if (!TEX[id]) return new THREE.MeshBasicMaterial({ color: 0xaa44aa, side: THREE.DoubleSide });
  const map = loader.load(TEX[id]);
  map.magFilter = THREE.NearestFilter; map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.1 });
}
const nodes = DATA.members.map((member) => {
  const node = new THREE.Group();
  node.matrixAutoUpdate = false;
  let mesh;
  if (member.kind === "item") {
    // ItemDisplayRenderer spins 180° about Y; a flat item sprite then faces -Z at rest.
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material(member.id));
    mesh.rotation.y = Math.PI;
  } else {
    // A block model spans 0..1 from the display's origin corner.
    mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material(member.id));
    mesh.position.set(0.5, 0.5, 0.5);
  }
  node.add(mesh);
  rig.add(node);
  return node;
});

const toPose = (transform) => ({
  translation: new THREE.Vector3(...(transform.translation ?? [0, 0, 0])),
  left: new THREE.Quaternion(...(transform.leftRotation ?? [0, 0, 0, 1])),
  scale: new THREE.Vector3(...(transform.scale ?? [1, 1, 1])),
  right: new THREE.Quaternion(...(transform.rightRotation ?? [0, 0, 0, 1])),
});
const lerpPose = (from, to, progress) => ({
  translation: from.translation.clone().lerp(to.translation, progress), scale: from.scale.clone().lerp(to.scale, progress),
  left: from.left.clone().slerp(to.left, progress), right: from.right.clone().slerp(to.right, progress),
});
const rest = DATA.members.map((member) => toPose(member.transform));

// Replay every write up to \`tick\`: each starts from wherever the previous interpolation had got to.
function poseAt(played, tick) {
  const state = rest.map((restPose) => ({ from: restPose, to: restPose, start: 0, dur: 0 }));
  const valueAt = (slot, at) => (slot.dur <= 0 || at >= slot.start + slot.dur ? slot.to : lerpPose(slot.from, slot.to, Math.max(0, (at - slot.start) / slot.dur)));
  for (const write of played ? played.writes : []) {
    if (write.tick > tick) break;
    for (const [i, pose] of Object.entries(write.poses)) state[i] = { from: valueAt(state[i], write.tick), to: toPose(pose), start: write.tick, dur: write.duration };
  }
  return state.map((slot) => valueAt(slot, tick));
}
function apply(poses) {
  poses.forEach((pose, i) => {
    const matrix = nodes[i].matrix.compose(pose.translation, pose.left, pose.scale);
    matrix.multiply(new THREE.Matrix4().makeRotationFromQuaternion(pose.right));
    nodes[i].matrixWorldNeedsUpdate = true;
  });
}

`;
