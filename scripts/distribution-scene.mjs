// Keep hosted and offline native scene bundles in the same load order, scope
// and format. Callers choose the source of the bytes and whether to pack them.
export const styleText = source => source.trim().replace(/\r\n/g, "\n");

// Escape everything above U+00FF: one such character makes V8 keep the whole inlined source as two-byte UTF-16,
// doubling its resident size. \uXXXX means the same in strings, templates, regexes and identifiers, and it runs
// after trim(), which strips a leading byte-order mark.
const latin1 = (code) => code.replace(/[^\x00-\xff]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
// Escape </script inside inlined JS: a literal closing tag would end the block early. The marker is how
// scripts/site.mjs finds a deferred module in the page.
export function scriptBlock(src, source, pack) {
  const text = latin1(source.replace(/\r\n/g, "\n")).replace(/<\/script/gi, "<\\/script");
  return `// ---- ${src} ----\n${pack ? pack(text, "js") : text}`;
}

export function sceneBundle(group, parts, pack) {
  // Script evaluation can finish while another scene is active. Eager builders belong to the requested group;
  // later asynchronous build batches scope themselves explicitly. Standalone data-bundle tools have no models.
  // A scene implementation is a separate fetch group, but its eager builders still belong to the scene's owner.
  const scope = group.endsWith("-scene") ? group.slice(0, -6) : group;
  // A copy that runs after its group is present (a late arrival after a timed-out load) returns before redefining
  // anything: the live modules keep their state.
  parts.unshift(`(window.BL.models?.withScope || ((_scope, build) => build()))(${JSON.stringify(scope)}, (() => {`,
    `if (window.BL.deferred && window.BL.deferred.present(${JSON.stringify(group)})) return;`);
  // the parentheses mark the arrow as run at once, so V8 compiles it eagerly instead of parsing it twice
  parts.push("}));");
  return pack(`${parts.join("\n\n")}\n`, "js");
}
