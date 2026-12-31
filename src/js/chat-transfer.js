// A listener moves between two trusted tabs, or a host opens a silent island camera alongside the call.
// No ticket, account, host position or room code in the URL.
// The destination uses its own session, joins silently, then waits for a gesture and successful playback.
(() => {
  "use strict";
  const BL = window.BL;
  const TIMEOUT = 120000;
  const send = (tab, origin, step, room, participant, linkSpeakers) => tab.postMessage({ type: "ooga-listener", step, room, participant, linkSpeakers }, origin);
  const matches = (e, tab, origin) => e.origin === origin && e.source === tab && e.data?.type === "ooga-listener";
  const source = (origin, current, leave, say) => {
    let target = null, timer = 0, room = null, studio = false, linked = false;
    const clear = () => {
      clearTimeout(timer);
      window.removeEventListener("message", receive);
      target = room = null;
    };
    const cancel = () => {
      if (target && !target.closed) send(target, origin, "cancel", room.id);
      clear();
    };
    const receive = (event) => {
      if (!target || !matches(event, target, origin)) return;
      const state = current(), { step } = event.data;
      if (room !== state?.room || (studio ? room.you?.rank !== "host" : state.voice.role !== "listener")) return cancel();
      if (step === "hello") send(target, origin, studio ? "studio" : "join", room.id, state.session.identity.participant, linked);
      if (step === "cancel") { clear(); say(studio ? "Camera setup cancelled. Your chat is still here." : "Still listening here."); }
      if (studio) {
        if (step === "opened" && event.data.room === room.id) clear();
        return;
      }
      if (step === "ready" && event.data.room === room.id && event.data.participant === state.session.identity.participant) {
        if (target.closed) return clear();
        const tab = target, id = room.id;
        clear();
        // Stop the original voice and Soundscape synchronously before allowing the new tab to be heard.
        leave();
        send(tab, origin, "moved", id);
      }
    };
    const open = (camera = false, linkSpeakers = true) => {
      if (!origin) return say("The island is unavailable. Still listening here.");
      cancel();
      room = current().room;
      studio = camera;
      linked = linkSpeakers;
      target = window.open(origin + "/?listenChat=1", "_blank");
      if (!target) return say("Allow pop-ups to open Ooga Booga Land. Your chat is still here.");
      window.addEventListener("message", receive);
      timer = setTimeout(cancel, TIMEOUT);
    };
    return { open: () => open(), studio: (links) => open(true, links), cancel, get hosting() { return studio && !!target; } };
  };

  const destination = (calls, origin, tab) => {
    let invited = null, joined = null, checking = false, ready = false, card = null, previous = null, done = false;
    const until = setTimeout(() => finish(false), TIMEOUT);
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(until);
      off();
      window.removeEventListener("message", receive);
      window.removeEventListener("pagehide", cancel);
      const restore = card && (card.node.contains(document.activeElement) || document.activeElement === document.body);
      card?.node.remove();
      if (!ok && joined && calls.room === joined) calls.leave();
      if (joined && !(ok && joined.studio)) calls.media.holdPlayback(false);
      if (restore) {
        const target = previous !== document.body && previous?.isConnected && previous.getClientRects().length
          ? previous : document.querySelector(ok ? "#cloud-panel .hc-room-back" : "#cloud-panel .hc-chats-head .foot-primary");
        target?.focus({ preventScroll: true });
      }
      if (!ok && !tab.closed) send(tab, origin, "cancel", invited?.room);
    };
    const cancel = () => finish(false);
    const move = async () => {
      try {
        await calls.media.preparePlayback();
        if (done || calls.room !== joined || tab.closed || calls.identity()?.participant !== invited.participant) return cancel();
        ready = true;
        send(tab, origin, "ready", joined.id, invited.participant);
      } catch {
        BL.hud?.toast("Couldn’t play audio here. Keep listening in Ooga Chat.");
        cancel();
      }
    };
    const sync = async () => {
      if (!invited || done || checking) return;
      if (joined) {
        if (joined.studio) {
          if (calls.room !== joined || tab.closed) return cancel();
          if (!joined.connection) return;
          if (joined.you?.rank !== "host") return cancel();
          send(tab, origin, "opened", joined.id);
          return finish(true);
        }
        if (calls.room !== joined || calls.media.state.phase === "failed") return cancel();
        if (joined.connection && !card && calls.media.playbackReady()) {
          card = BL.voiceHandoff.build({ onSwitch: move, onDismiss: cancel });
          card.node.querySelector(".voice-handoff-title").textContent = "Move audio here?";
          card.node.querySelector(".voice-handoff-body").textContent = "Ooga Chat will keep playing in the other tab until you move.";
          const take = card.node.querySelector(".foot-primary");
          take.textContent = "Move audio here";
          card.node.classList.add("hc-transfer");
          card.node.setAttribute("data-own-escape", "");
          previous = document.activeElement;
          document.body.append(card.node);
          card.open();
          take.focus({ preventScroll: true });
        }
        return;
      }
      if (!calls.available() || !calls.identity()) return;
      if (calls.room || calls.identity().participant !== invited.participant) {
        BL.hud?.toast("Use the same GitHub account in both tabs. Audio stayed in Ooga Chat.");
        return cancel();
      }
      checking = true;
      try {
        const result = await calls.list();
        const entry = BL.chatHosts.parseList(result.chats)?.find((item) => item.id === invited.room);
        if (done || !entry || calls.room || calls.identity()?.participant !== invited.participant) return cancel();
        calls.media.holdPlayback(true);
        calls.open({ ...entry, linkSpeakers: invited.linkSpeakers !== false }, invited.step === "studio");
        joined = calls.room;
        if (!joined) { calls.media.holdPlayback(false); return cancel(); }
        BL.cloudPanel.preview(entry.id);
      } catch { return cancel(); }
      finally { checking = false; }
      sync();
    };
    const receive = (event) => {
      if (!matches(event, tab, origin)) return;
      const data = event.data;
      if (data.step === "cancel") return cancel();
      if (ready && data.step === "moved" && joined && data.room === joined.id) return finish(true);
      if (invited || (data.step !== "join" && data.step !== "studio") || !/^[\w-]{16}$/.test(data.room)) return;
      invited = data;
      sync();
    };
    const off = calls.subscribe(sync);
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", cancel);
    send(tab, origin, "hello");
  };
  BL.chatTransfer = { source, destination };
})();
