// Trusted chamber worklet, mono at 16 kHz. The first byte belongs to the
// relay. Audio is square-root companded, giving quiet speech more precision.
class LandVoice extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pool=Array.from({length:3},()=>new Uint8Array(641));
    this.frame=null;
    this.capture=false;
    this.offset=1;
    this.channels=Array.from({length:8},()=>({ring:new Float32Array(4096),read:0,size:0,start:0}));
    this.port.onmessage=({data})=>{
      if (typeof data==="boolean") {
        this.capture=data;
        this.offset=1;
      } else if (typeof data==="number") {
        const channel=this.channels[data];
        channel.size=0;
      } else if (data.recycle) this.pool.push(data.recycle);
      else {
        const channel=this.channels[data[0]];
        // Keep two frames of headroom for bursts between game renders.
        // Start on a deadline so a lone frame cannot survive until re-entry.
        if (!channel.size) channel.start=currentFrame+1280;
        if (channel.size>2560) {
          channel.read=(channel.read+channel.size-1280)&4095;
          channel.size=1280;
        }
        let write=channel.read+channel.size;
        for (let i=1;i<data.length;i++) {
          const v=(data[i]-128)/127;
          channel.ring[write++ & 4095]=v*Math.abs(v);
        }
        channel.size+=640;
      }
    };
  }
  process(inputs,outputs) {
    const input=inputs[0][0], output=outputs[0][0];
    if (this.capture && input) {
      for (let i=0;i<input.length;i++) {
        const frame=this.frame || (this.frame=this.pool.pop());
        if (!frame) break;
        const v=input[i];
        frame[this.offset++]=128+Math.round(127*Math.sign(v)*Math.sqrt(Math.min(1,Math.abs(v))));
        if (this.offset===frame.length) {
          this.frame=null;
          this.port.postMessage(frame,[frame.buffer]);
          this.offset=1;
        }
      }
    }
    for (let slot=0;slot<this.channels.length;slot++) {
      const channel=this.channels[slot];
      if (!channel.size || currentFrame<channel.start) continue;
      const n=Math.min(output.length,channel.size);
      for (let i=0;i<n;i++) output[i]+=channel.ring[(channel.read+i)&4095];
      channel.read=(channel.read+n)&4095;
      channel.size-=n;
    }
    for (let i=0;i<output.length;i++) output[i]=Math.max(-1,Math.min(1,output[i]));
    return true;
  }
}
registerProcessor("land-voice",LandVoice);
