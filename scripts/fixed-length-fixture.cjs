// Local model of Cloudflare's fixed-length stream; reject mismatched framing.
globalThis.FixedLengthStream = class extends TransformStream {
  constructor(expected) {
    let received = 0;
    super({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > expected) throw new Error('Too many framed bytes');
        controller.enqueue(chunk);
      },
      flush() { if (received !== expected) throw new Error('Too few framed bytes'); },
    });
  }
};
