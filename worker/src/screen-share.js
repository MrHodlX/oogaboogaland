// The venue verifies the presenter and its live source before calling.
// Keep one clock per source. Recheck each recipient before every send.
export const VIDEO = 0x31564c42, AUDIO = 0x31414c42;

export const relayScreenFrame = (room, source, data, magic, now, receives) => {
  if (data.byteLength < 8 || new DataView(data).getUint32(4, true) !== source.generation) return;
  const audio = magic === AUDIO;
  if (audio) {
    if (!source.msg.audio || data.byteLength !== 16392 || now < source.nextSound) return;
    source.nextSound = now + 42;
  } else {
    if (magic !== VIDEO || data.byteLength < 28 || data.byteLength > 49152 || now < source.nextPicture) return;
    source.nextPicture = now + 80;
  }
  for (const q of room.players.values()) {
    if (!receives(room, q, source, audio, now)) continue;
    if (source.delivery) source.delivery.forward(q.ws, data, now);
    else room.send(q.ws, data);
  }
};
