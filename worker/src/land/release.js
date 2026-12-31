// The staging job verifies the whole reviewed frame before splitting it into
// immutable Worker assets. Only the frame handler can serve their contents.
export const release = "c9d9c74170ca9f8cc94725d8ad171c282de1210aa465e9f939a9c34d97dc527d";
export const archive = "2c19ce7134ba7723639fb3cbd6f24abb94cfcc942c8fcb38824b1f9d6405022e";
export const bytes = 127872107;
export const partSize = 20 * 1024 * 1024;
export const partName = (offset, digest = release) => digest + "-" + offset + ".bin";
export const origin = "https://breakwater-staging.wickedsmartbitcoin.workers.dev";
export const parent = "https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev";
// The same allowlist is embedded in the pinned frame. Its code is inline
// with exact hashes and all its art is included in the release.
export const policy = "default-src 'none'; script-src 'sha256-2ra9uJxGalGCkQG7OLyshwBqRCZVKRwGiw/HoHwKC1w=' " +
  "'sha256-esIWgkvQg9V0x9SJrIk6A9tCbvhdKbQguviVVHuGbdg='; style-src 'sha256-bAU3dhFbvMSuGJ6CyFFkPYvdec560M5mrmneuTqfFvE='; " +
  "img-src data:; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

// Separate origins, payloads and admission windows. A profile is never
// inferred from a request header or an arbitrary Worker variable.
export const staging = { environment: "staging", origin, parent, release, policy, bytes };
export const production = {
  environment: "production",
  release: "9e461f556b4b8e1b539ec74d34bc51edc5d70e2d772d4d9ddbe98fcff0ef033f",
  bytes: 11185832,
  scenery: "abf1bd663d4ced3e2c67f4435e398270bc6df0ae0b85e4e5ba68372e6fd979ae",
  sceneryBytes: 87516169,
  policy: policy.replace(/script-src '[^']+'/, "script-src 'sha256-7UmHgak69COGOHtpe63XRdkOlXuzlS/0ZIyBXX7kulg='"),
  parent: "https://oogabooga.land",
  origin: "https://breakwater-production.wickedsmartbitcoin.workers.dev"
};
export const breakwaterRelease = environment =>
  environment === "staging" ? staging : environment === "production" ? production : null;
