import { IdValue } from "./id";

/** A command storage (`/data storage`); get one from `dp.storage`. */
export class Storage extends IdValue {
  // Makes the class nominal, so a plain Id can't be passed where a storage is expected.
  private declare readonly brand: "storage";
}
