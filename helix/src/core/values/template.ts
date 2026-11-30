import { IdValue } from "./id";

/** A structure template shipped with {@link Datapack.addStructures}, for `place template`; get one from `dp.template`. */
export class Template extends IdValue {
  // Makes the class nominal, so a plain Id can't be passed where a template is expected.
  private declare readonly brand: "template";
}
