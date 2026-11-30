import { IdValue } from "./id";

/** A post effect shader (`assets/<ns>/post_effect/<name>.json`); get one from `dp.postEffect`. */
export class PostEffect extends IdValue {
  // Makes the class nominal, so a plain Id can't be passed where a shader is expected.
  private declare readonly brand: "postEffect";
}
