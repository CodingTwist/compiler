// Writes tags back to binary NBT, byte for byte as vanilla would.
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

export class Writer {
  private chunks: Buffer[] = [];

  private u8(value: number) {
    this.chunks.push(Buffer.from([value & 0xff]));
  }
  private i32(value: number) {
    const buffer = Buffer.alloc(4);
    buffer.writeInt32BE(value | 0);
    this.chunks.push(buffer);
  }
  private str(text: string) {
    const body = Buffer.from(text, "utf8");
    const head = Buffer.alloc(2);
    head.writeUInt16BE(body.length);
    this.chunks.push(head, body);
  }
  private payload(tag: Tag) {
    switch (tag.id) {
      case BYTE: {
        const buffer = Buffer.alloc(1);
        buffer.writeInt8(tag.v);
        this.chunks.push(buffer);
        break;
      }
      case SHORT: {
        const buffer = Buffer.alloc(2);
        buffer.writeInt16BE(tag.v);
        this.chunks.push(buffer);
        break;
      }
      case INT:
        this.i32(tag.v);
        break;
      case LONG: {
        const buffer = Buffer.alloc(8);
        buffer.writeBigInt64BE(tag.v);
        this.chunks.push(buffer);
        break;
      }
      case FLOAT: {
        const buffer = Buffer.alloc(4);
        buffer.writeFloatBE(tag.v);
        this.chunks.push(buffer);
        break;
      }
      case DOUBLE: {
        const buffer = Buffer.alloc(8);
        buffer.writeDoubleBE(tag.v);
        this.chunks.push(buffer);
        break;
      }
      case BYTE_ARRAY: {
        this.i32(tag.v.length);
        for (const value of tag.v) {
          const buffer = Buffer.alloc(1);
          buffer.writeInt8(value);
          this.chunks.push(buffer);
        }
        break;
      }
      case STRING:
        this.str(tag.v);
        break;
      case LIST: {
        // Vanilla writes an empty list with element id END.
        this.u8(tag.v.items.length === 0 ? END : tag.v.elem);
        this.i32(tag.v.items.length);
        for (const it of tag.v.items) this.payload(it);
        break;
      }
      case COMPOUND: {
        for (const [name, child] of tag.v) {
          this.u8(child.id);
          this.str(name);
          this.payload(child);
        }
        this.u8(END);
        break;
      }
      case INT_ARRAY: {
        this.i32(tag.v.length);
        for (const value of tag.v) this.i32(value);
        break;
      }
      case LONG_ARRAY: {
        this.i32(tag.v.length);
        for (const value of tag.v) {
          const buffer = Buffer.alloc(8);
          buffer.writeBigInt64BE(value);
          this.chunks.push(buffer);
        }
        break;
      }
    }
  }

  root(name: string, tag: Tag): Buffer {
    this.u8(COMPOUND);
    this.str(name);
    this.payload(tag);
    return Buffer.concat(this.chunks);
  }
}
