// A venue the Worker no longer hosts (a kind's `closedVenues`, games.js) answers a page from before that with a kick,
// which its link (game-net.js) takes as final and closes on, rather than a refusal it would keep retrying. No object is
// woken. Older clients still stop on "closed" when a newer page can rejoin.
export const closedGame = (reload = false) => {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  const kick = { t: "kick", reason: "closed" };
  if (reload) kick.reload = true;
  server.send(JSON.stringify(kick));
  return new Response(null, { status: 101, webSocket: client });
};
