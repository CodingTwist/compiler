// Reads a binary NBT buffer into tags, keeping each tag's type id.
import {
  BYTE,
  BYTE_ARRAY,
  COMPOUND,
  DOUBLE,
  END,
  FLOAT,
  INT,
  INT_ARRAY,
  LIST,
  LONG,
  LONG_ARRAY,
  SHORT,
  STRING,
  type Tag,
} from "./tags";

export class Reader {
  private i = 0;
  constructor(private readonly buf: Buffer) {}

  private u8() {
    return this.buf.readUInt8(this.i++);
  }
  private str() {
    const size = this.buf.readUInt16BE(this.i);
    this.i += 2;
    const text = this.buf.toString("utf8", this.i, this.i + size);
    this.i += size;
    return text;
  }
  private payload(id: number): Tag {
    switch (id) {
      case BYTE: {
        const value = this.buf.readInt8(this.i);
        this.i += 1;
        return { id: BYTE, v: value };
      }
      case SHORT: {
        const value = this.buf.readInt16BE(this.i);
        this.i += 2;
        return { id: SHORT, v: value };
      }
      case INT: {
        const value = this.buf.readInt32BE(this.i);
        this.i += 4;
        return { id: INT, v: value };
      }
      case LONG: {
        const value = this.buf.readBigInt64BE(this.i);
        this.i += 8;
        return { id: LONG, v: value };
      }
      case FLOAT: {
        const value = this.buf.readFloatBE(this.i);
        this.i += 4;
        return { id: FLOAT, v: value };
      }
      case DOUBLE: {
        const value = this.buf.readDoubleBE(this.i);
        this.i += 8;
        return { id: DOUBLE, v: value };
      }
      case BYTE_ARRAY: {
        const size = this.readI32();
        const bytes: number[] = [];
        for (let index = 0; index < size; index++) bytes.push(this.buf.readInt8(this.i++));
        return { id: BYTE_ARRAY, v: bytes };
      }
      case STRING:
        return { id: STRING, v: this.str() };
      case LIST: {
        const elem = this.u8();
        const size = this.readI32();
        const items: Tag[] = [];
        for (let index = 0; index < size; index++) items.push(this.payload(elem));
        return { id: LIST, v: { elem, items } };
      }
      case COMPOUND: {
        const fields = new Map<string, Tag>();
        for (;;) {
          const tt = this.u8();
          if (tt === END) break;
          const name = this.str();
          fields.set(name, this.payload(tt));
        }
        return { id: COMPOUND, v: fields };
      }
      case INT_ARRAY: {
        const size = this.readI32();
        const ints: number[] = [];
        for (let index = 0; index < size; index++) {
          ints.push(this.buf.readInt32BE(this.i));
          this.i += 4;
        }
        return { id: INT_ARRAY, v: ints };
      }
      case LONG_ARRAY: {
        const size = this.readI32();
        const longs: bigint[] = [];
        for (let index = 0; index < size; index++) {
          longs.push(this.buf.readBigInt64BE(this.i));
          this.i += 8;
        }
        return { id: LONG_ARRAY, v: longs };
      }
      default:
        throw new Error(`unsupported NBT tag id ${id} at byte ${this.i}`);
    }
  }
  private readI32() {
    const value = this.buf.readInt32BE(this.i);
    this.i += 4;
    return value;
  }

  /** Read a root (named) compound. Structures always have an empty root name. */
  root(): { name: string; tag: Tag } {
    const id = this.u8();
    if (id !== COMPOUND) throw new Error("structure root is not a compound");
    const name = this.str();
    return { name, tag: this.payload(COMPOUND) };
  }
}
