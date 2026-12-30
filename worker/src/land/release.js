// The staging job verifies the whole reviewed frame before splitting it into
// immutable Worker assets. Only the frame handler can serve their contents.
export const release = "c9d9c74170ca9f8cc94725d8ad171c282de1210aa465e9f939a9c34d97dc527d";
export const archive = "2c19ce7134ba7723639fb3cbd6f24abb94cfcc942c8fcb38824b1f9d6405022e";
export const bytes = 127872107;
export const partSize = 20 * 1024 * 1024;
export const partName = offset => release + "-" + offset + ".bin";
export const origin = "https://breakwater-staging.wickedsmartbitcoin.workers.dev";
export const parent = "https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev";
