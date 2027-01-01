// Screen sharing. Interleaved stereo at 48 kHz. Each socket packet holds 85 ms.
// At most three buffers in flight from the publisher. The listener drops
// stale audio instead of letting the room drift farther behind.
class ScreenSharePCM extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.sender = options.processorOptions.sender;
    this.generation = options.processorOptions.generation;
    this.free = [];
    this.queue = [];
    this.waiting = true;
    this.index = 0;
    if (this.sender) for (let i = 0; i < 3; i++) this.free.push(new Int16Array(8196));
    this.port.onmessage = ({ data }) => {
      if (typeof data === "number") {
        this.generation = data;
        this.index = 0;
      } else if (this.sender) this.free.push(new Int16Array(data));
      else {
        if (this.queue.length === 3) { this.queue.shift(); this.index = 0; }
        this.queue.push(new Int16Array(data, 8));
      }
    };
  }
  process(inputs, outputs) {
    if (this.sender) {
      const left = inputs[0][0], right = inputs[0][1], packet = this.free[0];
      if (!left || !packet) return true;
      for (let i = 0; i < left.length; i++) {
        packet[4 + this.index++] = Math.round(Math.min(1, Math.max(-1, left[i])) * 32767);
        packet[4 + this.index++] = Math.round(Math.min(1, Math.max(-1, right[i])) * 32767);
      }
      if (this.index === 8192) {
        this.index = 0;
        this.free.shift();
        const header = new DataView(packet.buffer);
        header.setUint32(0, 0x31414c42, true);
        header.setUint32(4, this.generation, true);
        this.port.postMessage(packet.buffer, [packet.buffer]);
      }
    } else if (this.queue.length) {
      // Keep one packet in reserve so a late arrival does not make a gap.
      if (this.waiting && this.queue.length < 2) return true;
      this.waiting = false;
      const left = outputs[0][0], right = outputs[0][1], packet = this.queue[0];
      for (let i = 0; i < left.length; i++) {
        left[i] = packet[this.index++] / 32768;
        right[i] = packet[this.index++] / 32768;
      }
      if (this.index === packet.length) { this.index = 0; this.queue.shift(); }
    } else this.waiting = true;
    return true;
  }
}
registerProcessor("screen-share-pcm", ScreenSharePCM);
