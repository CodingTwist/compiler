import { Marker, Pos } from "@helix-mc/helix";
import type { PlayerMotionInternals } from "./context";

/**
 * `init` (load): creates objectives, forceloads chunk `0 0`, and
 * summons the dummy marker.
 */
export function defineInit(internals: PlayerMotionInternals): void {
  const {
    fInit,
    marker,
    api,
    dummy,
    math,
    gm,
    store,
    prevVecK,
    prevIn,
    prevOut,
    prevMethod,
  } = internals;

  fInit.build((asServer) => {
    for (const objective of [
      api,
      dummy,
      math,
      gm,
      prevVecK,
      ...prevIn,
      ...prevOut,
      prevMethod,
      store,
    ])
      objective.init();

    asServer.forceload().remove(Pos(0, 0));
    asServer.forceload().add(Pos(0, 0));

    marker().kill();
    asServer.summon(
      Marker({
        uuid: [-725781337, 1317161479, -2007965756, -660627921],
        tags: ["smithed.strict", "smithed.entity"],
      }),
      Pos.exact(0, 0, 0),
    );
  });
}
