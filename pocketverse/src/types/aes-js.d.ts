// aes-js ships no types: only the parts the encrypted session storage uses.
declare module 'aes-js' {
  export const utils: {
    hex: { toBytes(hex: string): Uint8Array; fromBytes(bytes: Uint8Array): string };
    utf8: { toBytes(text: string): Uint8Array; fromBytes(bytes: Uint8Array): string };
  };
  export class Counter {
    constructor(initialValue: number);
  }
  export const ModeOfOperation: {
    ctr: new (key: Uint8Array, counter: Counter) => { encrypt(data: Uint8Array): Uint8Array; decrypt(data: Uint8Array): Uint8Array };
  };
}
