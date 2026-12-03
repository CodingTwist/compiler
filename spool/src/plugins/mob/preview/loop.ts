/** Viewer script: the render loop. */
export const LOOP = `let last = performance.now();
renderer.setAnimationLoop((now) => {
  const width = innerWidth, height = innerHeight;
  if (renderer.domElement.width !== width * devicePixelRatio) { renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); }
  if (playing) { tick = (tick + ((now - last) / 50) * +$("speed").value) % end; $("tick").value = tick; }
  last = now;
  $("tickOut").textContent = tick.toFixed(1);
  apply(editing !== null ? keyPose(editing) : poseAt(gesture, tick));
  controls.update();
  renderer.render(scene, camera);
});
`;
