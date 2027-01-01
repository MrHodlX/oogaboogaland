// Close-up lessons for the Timechain Sphere’s 3D projection.
(() => {
  "use strict";
  const BL = window.BL, M = BL.timechainMath;
  const amber = "#ffbc64", ice = "#70deff", mint = "#80f4be", coral = "#ff947f", ink = "#eaf4fb", dim = "#a0b9ca";
  const element = (parent, tag, value) => {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    parent.appendChild(node);
    return node;
  };
  const chapters = ["Proof", "Curve", "Add", "Double", "Field", "Keys", "Reverse", "Sign", "Verify", "Spend", "Compare"];
  const short = v => M.hex(v).slice(0, 6) + "…" + M.hex(v).slice(-6);
  const xy = P => P ? "(" + P.x + ", " + P.y + ")" : "𝒪";
  const create = (parent, hud, resetInput) => {
    const dialog = document.getElementById("curve-lab"), find = selector => dialog.querySelector(selector);
    const nav = find("nav"), chart = find("svg"), caption = find("figcaption"), controls = find("#curve-controls");
    const guide = find("section"), details = find("details"), math = find("details div");
    const prev = find("#curve-prev"), next = find("#curve-next");
    const depth = find("#curve-depth");
    const close = () => {
      if (!dialog.open) return;
      dialog.close();
      if (!document.getElementById("curve-stage").open) {
        const canvas = document.getElementById("scene");
        canvas.tabIndex = -1;
        canvas.focus({ preventScroll: true });
      }
    };
    hud.dismissOutside(dialog, close);
    let page = 0, mode = 0, multiple = 2, key = 3, other = false, buildKey = false, toy, actual, signed;
    const checks = [], answers = [];
    let ecdsaView = false, target = 13, guess = 1;
    // Each checkpoint asks for a prediction or transfer to a new case.
    const questions = [
      ["Which item stays in your wallet?", "Signature", "Private key", 1, "The signature travels with the spend. The private key stays secret."],
      ["If (x, y) fits, which point also fits?", "(x, −y)", "(−x, y)", 0, "Squaring either sign of y gives the same result."],
      ["What do we do after finding T?", "Keep T", "Take its opposite", 1, "The third intersection is the opposite of the sum."],
      ["What is 4G doubled?", "8G", "5G", 0, "4G + 4G = 8G. Adding just one G gives 5G."],
      ["On this grid, what is 32G?", "G", "𝒪", 0, "The count repeats after 31. Coordinates use 43 instead."],
      ["What does 8G + 4G + G give?", "12G", "13G", 1, "Add the counts. The coordinates follow the point rule."],
      ["Would a secret chosen from 1 to 64 be safe?", "Yes", "No", 1, "Just 64 candidate public points would cover every possibility."],
      ["Can a signer reuse k on other messages?", "No", "Yes", 0, "Two different challenges with the same nonce can reveal the signing key."],
      ["What must a verifier know?", "Private key", "Public key", 1, "The public key, message and signature are enough."],
      ["Would changing the second output also matter?", "Yes", "No", 0, "This signature commits to all outputs. Other signing modes can differ."],
      ["What keeps web traffic private?", "A signature", "Encryption", 1, "A signature authenticates data. Encryption keeps the contents private."]
    ];
    const checkpoint = () => {
      const [prompt, a, b, correct, why] = questions[page], picked = answers[page];
      const box = element(guide, "div");
      box.className = "curve-check";
      element(box, "h4", prompt);
      for (const [i, title] of [a, b].entries()) {
        const button = element(box, "button", title);
        button.dataset.answer = i;
        button.setAttribute("aria-pressed", String(i === picked));
      }
      if (picked !== undefined) {
        const feedback = element(box, "p", (picked === correct ? "Correct. " : "Try again. ") + why);
        feedback.className = picked === correct ? "right" : "retry";
      }
    };
    const svg = (tag, attrs, delay = 0) => {
      const el = document.createElementNS(chart.namespaceURI, tag);
      for (const name in attrs) el.setAttribute(name, attrs[name]);
      if (delay) {
        el.setAttribute("class", "curve-reveal");
        el.style.animationDelay = delay + "s";
      }
      chart.appendChild(el);
      return el;
    };
    const label = (x, y, text, color = dim, delay = 0, size = 16, anchor = "middle") => {
      svg("text", { x, y, fill: color, "font-size": size, "text-anchor": anchor }, delay).textContent = text;
    };
    const line = (x1, y1, x2, y2, stroke, delay = 0, width = 1) => {
      const path = svg("path", { d: "M" + x1 + "," + y1 + " L" + x2 + "," + y2, stroke, "stroke-width": width }, delay);
      if (delay) {
        path.setAttribute("pathLength", "1");
        path.setAttribute("class", "curve-trace");
      }
    };
    const dot = (cx, cy, fill, r, delay = 0) => svg("circle", { cx, cy, fill, r }, delay);
    const mark = (x, y, color, delay = 0) => {
      svg("circle", { cx: x, cy: y, r: 12, fill: color, opacity: 0.18, stroke: color }, delay);
      dot(x, y, "#091827", 7, delay);
      dot(x, y, color, 5, delay);
    };
    const explain = (title, intro, steps, prompt) => {
      chart.setAttribute("aria-label", caption.textContent + ". " + steps.join(" "));
      element(guide, "h3", title);
      element(guide, "p", intro);
      const list = element(guide, "ol");
      for (const step of steps) element(list, "li", step);
      element(guide, "strong", prompt);
    };
    const detail = (title, ...lines) => {
      element(math, "h4", title);
      for (const value of lines) element(math, "p", value);
    };
    const number = (name, v) => element(math, "code", name + "  " + M.hex(v));
    const choice = (name, action, selected) => {
      const b = element(controls, "button", name);
      b.type = "button"; b.dataset.choice = action;
      if (selected !== undefined) b.setAttribute("aria-pressed", String(selected));
      return b;
    };
    const options = names => names.forEach((name, i) => choice(name, i, mode === i));
    const proof = () => {
      caption.textContent = "A payment  /  what can everyone see?";
      const card = (x, y, w, h, stroke) => svg("rect", { x, y, width: w, height: h, rx: 12, fill: "#0b1a29", stroke });
      card(30, 18, 420, 96, amber);
      label(240, 47, "ALICE’S WALLET", amber);
      label(240, 83, "Private key stays here", ink, 0, 21);
      line(240, 114, 240, 158, amber, 0.3, 2);
      card(30, 158, 420, 175, ice);
      label(240, 188, "A NODE CHECKS", ice);
      label(240, 222, "Public key + signature", ink, 0.5, 19);
      label(240, 258, mode ? "10 BTC + 1 sat" : "10 BTC", mode ? coral : ink, 0.8, 22);
      const result = transaction(mode);
      label(240, 306, result.valid ? "✓ Signature valid" : "× Signature fails", result.valid ? mint : coral, 1.15, 21);
      options(["Original", "Add 1 sat"]);
      explain("Can anyone change Alice’s payment?", "Alice wants to send Bob 10 bitcoin. Computers that check payments are called nodes. They can see the amount. How do they know Alice authorized it?",
        ["Alice’s wallet keeps a secret number called a private key.",
          "It uses that number to make a signature for this payment. A node checks it using a public key.",
          "One satoshi (sat) is 0.00000001 bitcoin. Try adding one to Bob’s amount."],
        mode ? "The amount changed. The old signature fails. Choose Original to undo the edit." :
          "The same signature can be copied. Can it be reused for a different amount?");
      detail("The example", "We verify the fourth input of the BIP341 wallet test transaction. The amount shown is its first output. We hold the public key and signature fixed. This checks one signature, not the entire transaction.");
    };
    const real = () => {
      caption.textContent = "Real numbers  /  geometric model";
      const X = x => 224 + 74 * x, Y = y => 180 - 28 * y;
      for (let i = -5; i <= 5; i++) {
        if (Math.abs(i) <= 2) {
          line(X(i), 17, X(i), 341, i ? "#1d3a4e" : "#58778a");
          if (i) label(X(i), 354, i, dim, 0, 14);
        }
        line(32, Y(i), 460, Y(i), i ? "#1d3a4e" : "#58778a");
        if (i && !(i % 2)) label(18, Y(i) + 5, i, dim, 0, 14);
      }
      label(455, 200, "x"); label(210, 25, "y");
      // Parameterize from the turning point, with denser samples at its vertical tangent.
      let d = "";
      const left = -Math.cbrt(7);
      for (let i = -240; i <= 240; i++) {
        const x = left + (3 - left) * (i / 240) ** 2, y = Math.sign(i) * Math.sqrt(Math.max(0, x ** 3 + 7));
        d += (i === -240 ? "M" : "L") + X(x).toFixed(3) + "," + Y(y).toFixed(3);
      }
      svg("path", { d, stroke: ice, fill: "none", "stroke-width": 3 });
      label(310, 32, "y² = x³ + 7", ice, 0, 19);
      if (page === 1) {
        const y = [2, Math.sqrt(8), -Math.sqrt(8)][mode];
        mark(X(1), Y(y), mode ? mint : coral, 0.2);
        label(124, 136, mode ? "8 = 8" : "4 ≠ 8", mode ? mint : coral, 0.4, 24);
        options(["y = 2", "y = √8", "y = −√8"]);
        explain("Which dots belong?", "A public key comes from a point. To see what counts as a point, start on this smooth practice curve. Move across by x and up or down by y.",
          ["Set x to 1. The right side is 1³ + 7 = 8.", "Try y = 2. Squaring gives 4, so that point misses.", "Try both signs of √8. Each squares to 8."],
          "Only pairs that make the equation true belong. Bitcoin applies the rule using whole-number remainders.");
        detail("Why a curve?", "For each real x, the right side can be positive, zero or negative. That gives two, one or zero real y values. The leftmost point has x = −∛7 and y = 0.");
        return;
      }
      const { P, Q } = BL.timechainProjection;
      const a = mode === 0 ? P.x : mode === 1 ? 2 : -1.5, b = mode === 0 ? Q.x : a;
      const u = mode === 0 ? P.y : Math.sqrt(a ** 3 + 7), v = mode === 0 ? Q.y : mode === 2 ? -u : u;
      mark(X(a), Y(u), amber);
      label(X(a) - (mode === 2 ? 19 : 7), Y(u) + (mode ? -17 : 23), mode === 1 ? "P = Q" : "P", amber);
      if (mode !== 1) {
        mark(X(b), Y(v), amber);
        label(X(b) + 20, Y(v) + (mode === 2 ? 35 : 23), mode === 2 ? "−P" : "Q", amber);
      }
      if (mode === 2) {
        line(X(a), 22, X(a), 338, amber, 0.3, 2);
        label(293, 315, "P + (−P) = 𝒪", mint, 1, 20);
        explain("What cancels a point?", "Each point has an opposite. They share x and have opposite y values.",
          ["Join P to −P. Their line is vertical.", "Their sum is 𝒪, the point at infinity.", "𝒪 acts like zero. Adding it to P gives P back."],
          "𝒪 has no ordinary x or y coordinates.");
      } else {
        const m = mode ? 3 * a * a / (2 * u) : (v - u) / (b - a);
        const x = m * m - a - b, y = m * (a - x) - u;
        line(X(-2.6), Y(u + m * (-2.6 - a)), X(3), Y(u + m * (3 - a)), amber, 0.25, 2);
        mark(X(x), Y(-y), coral, 1.05);
        label(X(x) - (mode ? 40 : 14), Y(-y) - (mode ? 1 : 13), "T", coral, 1.05, 17, "end");
        line(X(x), Y(-y), X(x), Y(y), mint, 1.55, 2);
        mark(X(x), Y(y), mint, 2.25);
        label(X(x) - (mode ? 44 : 14), Y(y) + (mode ? 5 : 24), mode ? "2P" : "P + Q", mint, 2.25, 18);
        explain(mode ? "How do you add P to itself?" : "What does it mean to add two points?",
          "Bitcoin keys use a rule for adding points. A smooth curve makes that rule easy to see. Bitcoin itself uses a finite grid.",
          [mode ? "As Q slides into P, the line becomes the tangent at P." : "Draw the gold line through P and Q.",
            "Find its third intersection with the curve, T.", "Flip T across the x-axis. The green point is the sum."],
          mode ? "Doubling means P + P. The coordinates follow the curve rule." : "Try Opposites. What happens to the line?");
        detail("This drawing · rounded to three decimals", "Slope m ≈ " + m.toFixed(3) + "   ·   Sum ≈ (" + x.toFixed(3) + ", " + y.toFixed(3) + ")");
      }
      if (page === 2) {
        choice("Add", 0, mode === 0);
        choice("Opposites", 2, mode === 2);
      } else choice("Build 13G →", "jump");
      detail("The group law · SEC 1 §2.2.1", "For different x values, m = (y₂ − y₁)/(x₂ − x₁). For doubling, m = 3x₁²/(2y₁).",
        "x₃ = m² − x₁ − x₂. Then y₃ = m(x₁ − x₃) − y₁. A vertical line gives 𝒪, including doubling a point with y = 0.",
        "The axes use different scales. In the room, the dotted semicircle shows a half-turn around the x-axis. Only its endpoints are curve points. The Field chapter uses integer remainders.");
    };
    const grid = (ticks, scale) => {
      for (let i = 0; i < ticks.length; i++) {
        const a = i * 294 / (ticks.length - 1);
        line(41 + a, 28, 41 + a, 322, "#27475a");
        line(41, 322 - a, 335, 322 - a, "#27475a");
        label(41 + a, 344, ticks[i], dim, 0, 14);
        label(32, 327 - a, ticks[i], dim, 0, 14, "end");
      }
      label(356, 326, "x"); label(41, 18, "y");
      label(408, 44, scale, ice, 0, 15);
    };
    const legend = (i, name, value, color) => {
      label(410, 85 + i * 62, name, color, 0, 16);
      label(410, 106 + i * 62, value, ink, 0, 15);
    };
    const field = () => {
      caption.textContent = "Teaching grid  /  y² ≡ x³ + 7 mod 43";
      if (!toy) toy = M.multiples({ x: 32n, y: 3n }, 43n, 31);
      const G = toy[1], P = toy[multiple], S = toy[(multiple + 1) % 31];
      const X = x => 41 + Number(x) * 7, Y = y => 322 - Number(y) * 7;
      grid([0, 7, 14, 21, 28, 35, 42], "mod 43");
      for (let i = 1; i < 31; i++) dot(X(toy[i].x), Y(toy[i].y), ice, 3.6);
      const m = P && M.slope(P, G, 43n);
      if (P) {
        // A modular line consists of isolated residues, never a path between lattice sites.
        for (let j = 0n; j < 43n; j++) {
          const x = m === null ? G.x : j, y = m === null ? j : M.mod(G.y + m * (j - G.x), 43n);
          dot(X(x), Y(y), amber, 2.1, 0.05 + Number(j) / 65);
        }
        mark(X(P.x), Y(P.y), amber);
      }
      mark(X(G.x), Y(G.y), amber);
      if (S) {
        if (P) mark(X(S.x), Y(43n - S.y), coral, 1.12);
        mark(X(S.x), Y(S.y), mint, 1.75);
      }
      legend(0, "G", xy(G), amber);
      legend(1, multiple + "G", xy(P), amber);
      legend(2, "T", S && P ? xy({ x: S.x, y: 43n - S.y }) : "—", coral);
      legend(3, (multiple + 1) + "G", xy(S), mint);
      choice("− G", "less").disabled = multiple === 1;
      choice("+ G", "more").disabled = multiple === 31;
      choice("G + G", "double"); choice("Wrap", "wrap");
      explain("What happened to the smooth line?", "Imagine a clock with 43 positions, numbered 0 to 42. Count to 45 and you land on 2. The curve equation now compares where each side lands. Each blue dot passes.",
        ["Start with G = (32, 3). The number in " + multiple + "G counts how many copies we add.",
          !P ? "31G is 𝒪. Start again by adding G." : !S ? "30G is −G. The gold dots form a vertical line." :
            "Gold dots show the " + (multiple === 1 ? "tangent" : "line") + " modulo 43. At T, replace y = " + (43n - S.y) + " by 43 − " + (43n - S.y) + " = " + S.y + ".",
          multiple + "G + G = " + (multiple + 1) + "G = " + xy(S) + "."],
        "Try Wrap, then + G. Coordinates wrap at 43. The count wraps at 31.");
      detail("A complete small curve", "30 grid points plus 𝒪. G = (32, 3) works because 32³ + 7 and 3² both leave remainder 9. We chose this tiny curve for visibility. It offers no security.",
        "Division uses an inverse. For example, 6 × 36 ≡ 1 mod 43, so dividing by 6 means multiplying by 36.");
      if (P && S) detail("This addition · all values modulo 43",
        (multiple === 1 ? "m = 3 × 32² / (2 × 3)" : "m = (" + P.y + " − 3) / (" + P.x + " − 32)") + " ≡ " + m,
        "x = " + m + "² − 32 − " + P.x + " ≡ " + S.x, "y = " + m + " × (32 − " + S.x + ") − 3 ≡ " + S.y,
        "If a line touches the curve twice at one point, that intersection counts twice. Its markers can overlap.");
    };
    // A public, fixed 256-bit example. The prefix count is evaluated with the
    // same group law as the plotted multiples. No secret input is accepted.
    let prefix = 256;
    const fullKey = () => {
      const digits = "1" + "01101001".repeat(31) + "1001101";
      const count = BigInt("0b" + digits.slice(0, prefix));
      const point = M.multiply(count);
      caption.textContent = "Double and add  /  public example";
      for (let i = 0; i < digits.length; i++) {
        const color = digits[i] === "1" ? amber : "#335672";
        svg("rect", { x: 21 + i % 16 * 19, y: 24 + Math.floor(i / 16) * 19,
          width: 15, height: 15, rx: 3, fill: color, opacity: i < prefix ? 1 : 0.23 }, 0.006 * i);
      }
      legend(0, "Bits read", prefix + " / 256", ice);
      legend(1, "Doubles", String(prefix - 1), ink);
      legend(2, "Adds", String(digits.slice(1, prefix).split("1").length - 1), amber);
      legend(3, "Last bit", digits[prefix - 1], mint);
      choice("First bit", "first"); choice("Next bit", "bit").disabled = prefix === 256;
      choice("+16 bits", "row").disabled = prefix === 256; choice("All 256", "all"); choice("Back to G", "small");
      explain("Read one bit at a time", "This public number has 256 bits. Each square holds one bit. Gold means 1. Read each row from left to right, starting at the top.",
        ["Start with G for the leading 1. For every remaining bit, double the point.",
          "For a gold bit, also add G. For a blue bit, keep the double.",
          "Try First bit and Next bit. The prefix 1011 means 11. Check the changing point in the math below."],
        "Even a full-width scalar needs only 255 doubles and at most 255 extra additions with this method.");
      detail("Current prefix · " + prefix + " bits", digits.slice(0, prefix),
        "In binary, appending a bit b changes a count c to 2c + b. On the curve the corresponding point becomes 2P + bG. This variable-time teaching method is unsuitable for wallet secrets.");
      number("d", count); number("x(dG)", point.x); number("y(dG)", point.y);
    };
    const keys = () => {
      if (mode === 1) return fullKey();
      caption.textContent = "secp256k1  /  y² ≡ x³ + 7 mod p";
      if (!actual) actual = M.multiples(M.G, M.p, 64);
      const P = actual[key], y = other ? M.p - P.y : P.y, name = other ? "(n−" + key + ")G" : key + "G";
      const scale = v => Number(v) / Number(M.p) * 294;
      grid(["0", "¼p", "½p", "¾p", "p"], "sample");
      for (let i = 1; i <= 64; i++) {
        const A = actual[i];
        dot(41 + scale(A.x), 322 - scale(A.y), ice, 3.1, i * 0.009);
      }
      choice("− 1", "down").disabled = key === (other ? 64 : 1);
      choice("+ 1", "up").disabled = key === (other ? 1 : 64);
      choice("Flip y", "flip", other);
      choice("Build 13G", "build", buildKey); choice("256 bits", "wide");
      if (buildKey) {
        // Each highlighted point is an actual group element. There is no path between points.
        const steps = ["G", "2G", "4G", "8G", "8G + 4G", "12G + G"];
        [1, 2, 4, 8, 12, 13].forEach((d, i) => {
          const delay = 0.6 + i * 0.55, color = d === 13 ? mint : amber;
          mark(41 + scale(actual[d].x), 322 - scale(actual[d].y), color, delay);
          label(407, 85 + i * 43, steps[i], color, delay);
        });
        explain("Build 13G in five moves", "Starting from G, adding one copy at a time would take twelve more additions. Save the doubles and you can skip ahead.",
          ["Double three times to get 2G, 4G and 8G.", "Add the saved 4G to 8G to make 12G.", "Add G once more to reach 13G."],
          "13 in binary is 1101. Its three 1 bits select 8, 4 and 1.");
      } else {
        const x = 41 + scale(P.x);
        line(x, 28, x, 322, "#496679");
        mark(x, 322 - scale(M.p - y), coral, 0.65);
        mark(x, 322 - scale(y), mint, 0.85);
        legend(0, "1G…64G", "64 points", ice);
        legend(1, name, y & 1n ? "odd y" : "even y", mint);
        legend(2, "Opposite", "same x", coral);
        explain("One number makes a public key", "On Bitcoin’s curve everyone starts with the same point, G. Your secret number d counts how many copies to add. The resulting point P = dG can be shared.",
          ["Real wallets need an unpredictable secret. The examples here are public and unsafe for money.",
            "Try + 1. Each step adds G. The coordinates wrap at a huge prime called p.",
            "Flip y. The count wraps at a different prime, n. The counts d and n − d give opposite points with the same x."],
          "Computing dG is fast. Recovering a well-chosen d from P is the hard discrete logarithm problem.");
      }
      detail("Exact coordinates · hexadecimal", "Plot positions are rounded to pixels. Blue points are the first 64 positive multiples. p marks the excluded upper boundary. In the room, depth orders these points from G to 64G. Each curve point itself has only two coordinates.");
      number("d", other ? M.n - BigInt(key) : BigInt(key)); number("x", P.x); number("y", y);
      detail("Two primes · SEC 2 §2.4.1", "p = 2²⁵⁶ − 2³² − 977 sets the coordinate range. n is the order of G, so nG = 𝒪. The cofactor is 1, which means G generates the entire group.");
      number("p", M.p); number("n", M.n); number("Gx", M.G.x); number("Gy", M.G.y);
      detail("Key encodings",
        "Compressed SEC keys store x with a prefix, 02 for even y or 03 for odd y. BIP340 uses just x and selects the even y representative. A Bitcoin address encodes a spending destination. Its meaning depends on the output type.");
    };

    // Trace a calculation from the inputs to its result, with no interpolation of numeric values.
    const flow = (rows, accent) => {
      rows.forEach(([name, value], i) => {
        const y = 44 + i * 90, delay = 0.05 + 0.65 * i, color = i === 3 ? accent : i ? ice : amber;
        if (i) line(45, y - 70, 45, y - 20, color, delay - 0.55, 2);
        svg("circle", { cx: 45, cy: y, r: 19, stroke: color, fill: "#102a3c" }, delay);
        label(45, y + 6, i + 1, color, delay, 18);
        label(83, y - 6, name, color, delay, 16, "start");
        label(83, y + 21, value, ink, delay, 20, "start");
      });
    };
    // A cell represents one byte, in wire order. The labels carry the result without relying on color.
    const byteRow = (y, value, reference, delay) => {
      const hex = M.hex(value), expected = M.hex(reference);
      for (let i = 0; i < 32; i++) {
        const a = i * 2, pair = hex.slice(a, a + 2), equal = pair === expected.slice(a, a + 2);
        const fill = equal ? ice : coral;
        svg("rect", { x: 83 + 11 * i, y, width: 9, height: 8, fill, opacity: equal ? 0.3 + parseInt(pair, 16) / 365 : 1 }, delay);
      }
    };
    const reverse = () => {
      if (!toy) toy = M.multiples({ x: 32n, y: 3n }, 43n, 31);
      const A = toy[guess], B = toy[target], found = guess === target;
      caption.textContent = "Find the count  /  toy curve only";
      grid([0, 7, 14, 21, 28, 35, 42], "mod 43");
      for (const pt of toy) if (pt) dot(41 + Number(pt.x) * 7, 322 - Number(pt.y) * 7, ice, 3);
      mark(41 + Number(B.x) * 7, 322 - Number(B.y) * 7, mint);
      if (!found) mark(41 + Number(A.x) * 7, 322 - Number(A.y) * 7, amber, 0.18);
      legend(0, "Target", xy(B), mint);
      legend(1, guess + "G", xy(A), amber);
      legend(2, found ? "Match" : "Search", found ? "d = " + guess : "d = ?", found ? mint : ink);
      choice("− G", "guessDown").disabled = guess === 1;
      choice("+ G", "guessUp").disabled = guess === 30;
      choice("New target", "target");
      explain("Can you work backward?", "The green dot is public. Find its hidden count by advancing the gold dot until the coordinates match.",
        ["On this grid, at most 30 nonzero guesses suffice.", "Bitcoin has nearly 2²⁵⁶ possible private keys. Efficient doubling makes the forward trip short.", "No efficient classical method is known to recover a uniformly chosen secret from its public point."],
        found ? "You found it. Now try a new target." : "The spread of the dots alone proves nothing about security.");
      detail("The elliptic curve discrete logarithm problem", "Given G and P, find d such that P = dG. Generic classical algorithms such as Pollard’s rho take roughly √n group operations, on the order of 2¹²⁸ for secp256k1. This is an estimate, not a proof of a lower bound for every algorithm.",
        "A sufficiently large fault-tolerant quantum computer running Shor’s algorithm could solve this problem efficiently. Neither Bitcoin signature scheme shown here is post-quantum. This does not imply the same attack on SHA-256.");
    };
    const transaction = changed => {
      const index = 4 + Number(changed);
      if (!checks[index]) checks[index] = M.spend(changed);
      return checks[index];
    };
    const spend = () => {
      const a = transaction(mode), first = transaction(0);
      caption.textContent = "Taproot  /  input 4 of 9 · SIGHASH_ALL";
      flow([["First output · satoshis", mode ? "1,000,000,001" : "1,000,000,000"],
        ["SHA-256 of both outputs", short(a.outputs)], ["TapSighash digest", short(a.message)],
        ["Same public key and signature", a.valid ? "PASS" : "FAIL"]], a.valid ? mint : coral);
      byteRow(166, a.outputs, first.outputs, 0.7);
      byteRow(256, a.message, first.message, 1.35);
      options(["Original", "Add 1 sat"]);
      explain("Where does one satoshi matter?", "Back to Alice’s payment. An input spends money from an earlier payment. An output says how much goes where. In this example one signature covers both outputs.",
        ["A hash condenses the output details into a short result. Each strip shows 32 bytes. Coral marks changes.",
          "Change Bob’s amount. The hash changes, the message being checked changes and the original signature fails.",
          "A node also checks other rules, including whether each input is still available to spend."],
        "A valid signature leaves the amount and destination public.");
      detail("BIP341 wallet test vector · keyPathSpending[0]", "This is a published test transaction, not a broadcast. Input index 3 spends an output holding 504,000,000 sats. The nine inputs together fund the outputs. The signature is 64 bytes plus the explicit hash type 01.",
        "The output key commits to an internal key and a script tree through a tweak. We use the published output key and the fixed parts of the published signature message, replacing sha_outputs with SHA256 of the two serialized outputs before computing the tagged TapSighash hash.");
      for (const field of ["outputs", "message", "x", "r", "s", "e"]) number(field, a[field]);
      const sides = checks[6 + mode] || (checks[6 + mode] = M.balance(!!mode));
      detail("The two landing sites in Sign", "The gold ring marks sG. The blue dot marks R + eP. The paths show results arriving. Only the endpoints represent curve points. We compare both coordinates before rounding for the screen.");
      number("x(sG)", sides.left.x); number("y(sG)", sides.left.y);
      number("x(R + eP)", sides.right.x); number("y(R + eP)", sides.right.y);
    };
    const sign = () => {
      caption.textContent = "Schnorr  /  BIP340 vector 0";
      if (!signed) signed = M.vector();
      const { P, k, r, e, s } = signed;
      if (!checks[0]) checks[0] = M.schnorr(false);
      const reference = checks[0];
      if (!reference.valid || reference.x !== P.x || reference.r !== r || reference.s !== s) {
        element(guide, "h3", "Example check failed");
        element(guide, "p", "The calculation disagrees with BIP340 vector 0. The signing example has been withheld.");
        return;
      }
      flow([["Public example  ·  d = 3", "P = 3G"], ["One-time secret k", "R = kG"], ["Bind R, P and the message", "e = " + short(e)], ["Send x(R) and s", "s = k + e·d  (mod n)"]], mint);
      byteRow(76, P.x, P.x, 0.05);
      byteRow(166, r, r, 0.7);
      byteRow(256, e, e, 1.35);
      byteRow(346, s, s, 2);
      explain("How can a key authorize a spend?", "A signature links a message to a public key. Anyone can check the link while the signer keeps the private key secret.",
        ["Make a fresh nonce k, a secret number for this signature. Its public point is R.",
          "Hash the x coordinates of R and P together with the message to get a challenge e.",
          "Combine k with e times the secret d. Send the result s alongside x(R)."],
        "Never reuse a nonce for different messages. That can expose the private key.");
      detail("What is actually signed?", "This published example uses 32 zero bytes as its message and 32 more for auxiliary input. It demonstrates Schnorr signing alone. It is not a transaction.",
        "In a Taproot key-path spend, the output key includes a tweak to the internal key. BIP341 builds a tagged TapSighash digest from the transaction and spent-output data selected by the sighash mode. That digest becomes the BIP340 message.");
      detail("BIP340 default signing · vector 0", "Each strip shows 32 bytes, with larger bytes brighter. From the top they encode x(P), x(R), e and s. This calculation matches the published key and signature.",
        "Normalize d and k to give even y for P and R, replacing a scalar a by n − a if needed. Here 3G already has even y.",
        "H(tag, data) = SHA256(SHA256(tag) ‖ SHA256(tag) ‖ data). The repeated tag hash separates uses of SHA256. ‖ joins byte strings.",
        "Mask the 32-byte d with XOR against H(BIP0340/aux, aux). Hash the masked bytes ‖ x(P) ‖ message with tag BIP0340/nonce. Reduce modulo n, reject zero and normalize to get k.",
        "e = H(BIP0340/challenge, x(R) ‖ x(P) ‖ message) mod n. Read hashes as big-endian integers. The 64-byte signature is r ‖ s, 32 bytes each.");
      number("x(P)", P.x); number("k (public example only)", k); number("e", e); number("r", r); number("s", s);
    };
    const verify = ecdsa => {
      const name = ecdsa ? "ECDSA" : "Schnorr", index = (ecdsa ? 2 : 0) + mode;
      caption.textContent = ecdsa ? "ECDSA  /  BIP143 · P2WPKH" : "Schnorr  /  BIP340 vector 0";
      if (!checks[index]) checks[index] = ecdsa ? M.ecdsa(mode) : M.schnorr(mode);
      const { x, r, s, message, e, u, v, R, valid } = checks[index];
      const value = R && (ecdsa ? R.x % M.n : R.x);
      const match = value === r;
      flow([[mode ? "One bit changed" : "Original 32 bytes", short(message)],
        ecdsa ? ["Rebuild a point from z, r, s, P", "X = (z/s)G + (r/s)P"] : ["Recompute e = " + short(e), "R′ = sG − eP"],
        ["Expected r", short(r)], [(valid ? "PASS" : "FAIL") + "   /   " + (ecdsa ? "x(X) mod n" : "x(R′)"), R ? short(value) : "Point at infinity"]], valid ? mint : coral);
      byteRow(256, r, r, 1.35);
      if (R) byteRow(346, value, r, 2);
      options(["Original", "Flip one bit"]);
      choice(ecdsa ? "Use Schnorr" : "Use ECDSA", "scheme");
      const result = valid ? "The signature checks out." : "The signature fails.";
      if (ecdsa) {
        explain("Same curve, different check", "Legacy and SegWit v0 signature checks use ECDSA. This example checks a published signature for a SegWit v0 payment.",
          ["Start with the digest z, public key P and signature numbers r and s.",
            "Use s to scale two counts, then add their points. Call the result X.",
            "Compare x(X) modulo n with r. " + result],
          "Here r is reduced modulo n. Schnorr uses the full x coordinate and requires even y.");
        detail("SEC 1 §4.1.4 · BIP143 Native P2WPKH", "The digest is the example’s double SHA256 with SIGHASH_ALL. The public key starts with 02. The signature below is decoded from DER, excluding its trailing 01 sighash byte.",
          "For a valid public key, require 1 ≤ r,s < n. With nonce k, signing gives r = x(kG) mod n and s = k⁻¹(z + rd) mod n. Zero r or s requires a retry.",
          "Compute u = zs⁻¹ and v = rs⁻¹ modulo n. Then X = uG + vP. Reject infinity. A valid signature gives X = kG because P = dG.");
        number("u", u); number("v", v);
      } else {
        explain("Can you spot a changed message?", "The verifier knows P, the message and the signature. It can reconstruct the nonce point without knowing either secret.",
          ["Hash again to get e. Subtract e copies of P from s copies of G.",
            "The rebuilt point must exist, have even y and match the signed x coordinate.",
            (mode ? "Only the last message bit changed. " : "") + result],
          "Try both messages. The public key and signature stay fixed.");
        detail("Why the secrets cancel · BIP340", "sG = (k + ed)G = kG + e(dG) = R + eP. Subtract eP to recover R. Changing the message changes e in this example.",
          "Lift the 32-byte key x to an even-y point P, rejecting invalid x. Split the 64-byte signature into r and s. Require r < p and s < n. Compute e with the BIP0340/challenge tag.",
          "Taproot key-path signatures use 64 bytes with the default sighash. An explicit valid non-default sighash appends one byte.");
        number("e", e);
      }
      detail(name + " · exact values", "The two strips each show 32 bytes. Brighter blue means a larger byte. Coral marks a different byte in the result. The check uses every bit. Full transaction validation also applies script and consensus rules.");
      number("x(P)", x); number(ecdsa ? "z" : "message", message); number("r", r); number("s", s);
      if (R) {
        number(ecdsa ? "x(X)" : "x(R′)", R.x); number(ecdsa ? "y(X)" : "y(R′)", R.y);
        detail(result, (match ? "Match" : "Mismatch") + " on r." + (ecdsa ? "" : R.y & 1n ? " Odd y fails too." : " Even y passes."));
      }
    };
    const review = [
      ["What is a private key?", "A secret number", "A payment address", 0, "It is an unpredictable integer between 1 and n − 1."],
      ["What can a verifier share safely in this example?", "The signing secret", "The public point", 1, "P = dG is public. Revealing d gives away signing power."],
      ["How can we calculate 13G quickly?", "Multiply both coordinates by 13", "Double and add points", 1, "Double to get 2G, 4G, 8G. Add 8G + 4G + G."],
      ["Why is a random secret hard to recover?", "No efficient classical inverse is known", "The curve equation is hidden", 0, "The equation and G are public. Finding d from dG is the discrete logarithm problem."],
      ["How does a node check this Schnorr signature?", "Compare sG and R + eP", "Decrypt the secret", 0, "The node also checks the encodings, ranges and even-y convention."],
      ["Why did adding a satoshi matter?", "All signatures cover every output", "This signature covers both outputs", 1, "SIGHASH_ALL commits to the outputs. Different signing modes can cover different data."],
      ["Two payments spend the same coin. Can signatures alone pick a winner?", "Yes", "No", 1, "Both signatures can be valid. Nodes enforce the unspent-output rule and compare cumulative work across valid histories."]
    ];
    const attempts = [];
    const recap = () => {
      const box = element(guide, "div");
      box.className = "curve-review";
      const i = attempts.length;
      if (i === review.length) {
        const score = attempts.filter((a, j) => a === review[j][3]).length;
        element(box, "h4", "You answered " + score + " of 7 correctly");
        element(box, "p", "Try explaining why a valid signature alone cannot stop a double spend. Then check your explanation against the Bitcoin chapter.");
        element(box, "button", "Try again").dataset.review = "reset";
        return;
      }
      const [q, a, b, right, why] = review[i];
      element(box, "h4", "Check your understanding · " + (i + 1) + " / 7");
      element(box, "p", q);
      for (const [j, answer] of [a, b].entries()) {
        const button = element(box, "button", answer);
        button.addEventListener("click", () => {
          if (attempts.length !== i) return;
          attempts.push(j);
          button.setAttribute("aria-pressed", "true");
          const response = element(box, "strong", (j === right ? "Correct. " : "Take another look. ") + why);
          if (j !== right) response.className = "retry";
          const more = element(box, "button", i === review.length - 1 ? "See results" : "Next question →");
          more.dataset.review = "next";
          more.focus({ preventScroll: true }); more.scrollIntoView({ block: "nearest" });
        });
      }
    };
    const references = [
      ["SEC 1", "https://www.secg.org/sec1-v2.pdf"], ["SEC 2", "https://www.secg.org/sec2-v2.pdf"],
      ["BIP143", "https://bips.dev/143/"], ["BIP340", "https://bips.dev/340/"], ["BIP341", "https://bips.dev/341/"],
      ["Taproot vectors", "https://github.com/bitcoin/bips/blob/master/bip-0341/wallet-test-vectors.json"],
      ["Bitcoin validation", "https://developer.bitcoin.org/devguide/block_chain.html"],
      ["libsecp256k1", "https://github.com/bitcoin-core/secp256k1"],
      ...[7748, 8032, 8446, 8017].map(n => ["RFC " + n, "https://www.rfc-editor.org/rfc/rfc" + n + ".html"])
    ];
    const sources = () => {
      for (const [name, link] of references) {
        const anchor = element(math, "a", name);
        anchor.className = "curve-source"; anchor.href = link; anchor.target = "_blank"; anchor.rel = "noopener noreferrer";
      }
    };
    const compare = () => {
      caption.textContent = ["Bitcoin  /  spend authorization", "TLS 1.3  /  one possible handshake", "Curves  /  different conventions", "Tools  /  what each protects"][mode];
      options(["Bitcoin", "Web", "Curves", "Tools"]);
      if (!mode) {
        flow([["An earlier output", "Spending conditions"], ["Wallet selects what to sign", "Transaction digest"], ["Taproot key path", "Schnorr signature"], ["Nodes check the spend", "Signature + other rules"]], mint);
        explain("What does Bitcoin protect?", "A signature authorizes what the signed message commits to. It leaves the payment data public.",
          ["A hash condenses data into a digest. Anyone can compute it.",
            "A signature lets others check authorization under a specific key.",
            "Nodes also check that inputs are unspent and all other rules hold."],
          "Two payments can each have valid signatures yet try to spend the same coin. Only one can survive in a valid history.");
        detail("Consensus and work", "Nodes check transactions against the available unspent outputs. They reject a block that spends the same output twice, regardless of work. A block header’s double SHA-256 hash must meet its target.",
          "Among competing valid branches a node follows the one with the most cumulative proof of work. Equal-work tips can temporarily disagree. Subsidy and fees reward miners whose blocks remain in the accepted chain.");
      } else if (mode === 1) {
        flow([["Shared secret  ·  key agreement", "X25519"], ["Derive traffic keys", "HKDF"], ["Server authentication example", "ECDSA with P-256"], ["Protect application records", "AES-GCM"]], mint);
        explain("A website needs privacy too", "A typical authenticated TLS 1.3 connection combines several tools. Each solves a different problem.",
          ["X25519 helps two sides agree on a secret. HKDF derives keys.",
            "With a trusted certificate, a server can authenticate the handshake with a signature.",
            "Symmetric encryption with authentication protects the traffic."],
          "RSA-PSS is another signature option. It uses modular exponentiation instead of curve points.");
      } else if (mode === 3) {
        flow([["Hash · SHA-256", "Data → digest"], ["Signature · RSA-PSS", "Message → proof"], ["Key agreement · X25519", "Two sides → secret"], ["Encryption · AES-GCM", "Plaintext → ciphertext + tag"]], mint);
        explain("Which tool solves which problem?", "A node needs to check permission. A website also needs to keep traffic private.",
          ["SHA-256 is public. A digest alone cannot identify a signer.",
            "RSA-PSS and Schnorr both sign, with different mathematical assumptions. X25519 instead establishes a shared secret.",
            "AES-GCM uses a symmetric key and nonce to encrypt and authenticate records."],
          "Bitcoin’s on-chain payment data remains public.");
        detail("Different assumptions", "RSA-PSS uses a probabilistic encoding and RSA modular exponentiation. Factoring the modulus would break RSA. Bitcoin’s signatures rely on a different problem, the elliptic curve discrete logarithm.");
      } else {
        flow([["Bitcoin  ·  Weierstrass", "secp256k1  /  a = 0"], ["Also Weierstrass", "P-256  /  a = −3"], ["Montgomery  ·  key agreement", "X25519"], ["Twisted Edwards  ·  signatures", "Ed25519"]], mint);
        explain("A curve is one design choice", "Elliptic-curve cryptography (ECC) is a family. Choosing a curve still leaves the protocol, encoding and hash rules to specify.",
          ["Bitcoin’s secp256k1 has small coefficients a = 0, b = 7.",
            "P-256 uses another prime, coefficients and base point. Both curves support ECDSA.",
            "X25519 and Ed25519 share a field, but use different operations and encodings."],
          "A similar key length does not make these systems interchangeable.");
      }
      detail("Why secp256k1 stands out", "The form y² = x³ + 7 over this field allows an efficient map from one point to another called an endomorphism. Bitcoin Core’s libsecp256k1 uses it to split a multiplication during verification. This speeds up the calculation.",
        "P-256 is also called secp256r1. X25519 and Ed25519 work modulo 2²⁵⁵ − 19. X25519 uses a Montgomery u coordinate for key agreement. Ed25519 encodes y with a sign bit for x. Bitcoin’s BIP340 encodes x with an implicit even y.");
      detail("Further reading", "SEC 1 §§2.2, 4.1 · SEC 2 §§2.4.1–2 · BIP143 Native P2WPKH · BIP340 specification and test vector 0 · BIP341 key path spending · bitcoin-core/secp256k1 implementation details",
        "RFC 7748 §§5–6 · RFC 8032 §5.1 · RFC 8446 §§4, 5, 7 · RFC 8017 §8.1");
    };
    const pages = [proof, real, real, real, field, keys, reverse, sign, () => verify(ecdsaView), spend, compare];
    const render = () => {
      const focus = controls.contains(document.activeElement) ? document.activeElement.dataset.choice : null;
      chart.replaceChildren(); controls.replaceChildren(); guide.replaceChildren(); math.replaceChildren();
      pages[page]();
      checkpoint();
      if (page === 10) { recap(); sources(); }
      if (focus) {
        const button = controls.querySelector('[data-choice="' + focus + '"]');
        if (button && !button.disabled) button.focus({ preventScroll: true });
        else next.focus({ preventScroll: true });
      }
    };
    const go = (i, initial = 0) => {
      page = i; mode = i === 3 ? 1 : initial;
      find("header small").textContent = "Timechain Sphere  /  " + (i + 1) + " of " + chapters.length;
      if (i === 8) ecdsaView = false;
      details.open = depth.value === "2";
      find("summary").textContent = i === 10 ? "Technical notes and sources" : "Show the math";
      prev.disabled = !i;
      find("#curve-try").hidden = !!i || !projection.canStart;
      prev.hidden = !find("#curve-try").hidden;
      next.textContent = i === chapters.length - 1 ? "Finish ✓" : chapters[i + 1] + " →";
      for (let j = 0; j < nav.children.length; j++) {
        const b = nav.children[j];
        if (j === i) b.setAttribute("aria-current", "step");
        else b.removeAttribute("aria-current");
      }
      const current = nav.children[i];
      nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
      render();
      find("#curve-scroll").scrollTop = 0;
    };
    const click = e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.review) {
        if (b.dataset.review === "reset") attempts.length = 0;
        guide.querySelector(".curve-review").remove();
        recap();
        const box = guide.querySelector(".curve-review");
        box.querySelector("button").focus({ preventScroll: true }); box.scrollIntoView({ block: "nearest" });
      } else if (b.closest(".curve-review")) return;
      else if (b.dataset.answer !== undefined) {
        answers[page] = Number(b.dataset.answer);
        b.parentNode.remove(); checkpoint();
        guide.querySelector('[data-answer="' + answers[page] + '"]').focus({ preventScroll: true });
        guide.querySelector(".curve-check p").scrollIntoView({ block: "nearest" });
      } else if (b.id === "curve-try") {
        if (projection.canStart) { close(); projection.start(); }
      } else if (b.id === "curve-close") close();
      else if (b === next && page === chapters.length - 1) { close(); page = 0; }
      else if (b === next || b === prev) go(page + (b === prev ? -1 : 1));
      else if (b.parentNode === nav) go(Number(b.dataset.page));
      else if (b.id === "curve-replay") render();
      else {
        const action = b.dataset.choice;
        if (action === "jump") { buildKey = true; other = false; key = 13; go(5); return; }
        if (action === "wide") { mode = 1; prefix = 256; }
        else if (action === "small") mode = 0;
        else if (action === "first") prefix = 1;
        else if (action === "bit" || action === "row") prefix = Math.min(256, prefix + (action === "bit" ? 1 : 16));
        else if (action === "all") prefix = 256;
        else if (action === "scheme") { ecdsaView = !ecdsaView; mode = 0; }
        else if (action === "guessDown") guess--;
        else if (action === "guessUp") guess++;
        else if (action === "target") { target = (target + 10) % 29 + 2; guess = 1; }
        else if (action === "less") multiple--;
        else if (action === "more") multiple++;
        else if (action === "double") multiple = 1;
        else if (action === "wrap") multiple = 30;
        else if (action === "build") { key = 13; other = false; buildKey = !buildKey; }
        else if (action === "flip") { other = !other; buildKey = false; }
        else if (action === "up" || action === "down") {
          key += (action === "up" ? 1 : -1) * (other ? -1 : 1);
          buildKey = false;
        }
        else mode = Number(action);
        render();
      }
    };
    const keydown = e => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (depth.contains(e.target) || e.altKey || e.metaKey || e.ctrlKey || e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const i = page + (e.key === "ArrowLeft" ? -1 : 1);
      if (i >= 0 && i < chapters.length) { go(i); nav.children[i].focus(); }
    };
    const open = (chapter, selection) => {
      if (dialog.open) return;
      if (!nav.childElementCount) chapters.forEach((title, i) => {
        const b = element(nav, "button", title);
        b.type = "button"; b.dataset.page = i;
      });
      resetInput();
      depth.options[0].disabled = projection.following;
      dialog.showModal();
      if (chapter === 5) {
        key = selection + 1; buildKey = other = false;
      }
      if (chapter === 4) multiple = 2;
      go(chapter ?? page, chapter === 9 ? selection : 0);
    };
    dialog.addEventListener("click", click);
    dialog.addEventListener("keydown", keydown);
    const projection = BL.timechainProjection.create(parent, open, resetInput);
    const chooseDepth = () => {
      if (depth.value === "0") {
        depth.value = "1"; close(); projection.discover();
      } else details.open = depth.value === "2";
    };
    depth.addEventListener("change", chooseDepth);
    return { get verdict() { return projection.verdict; }, node: projection.node, pickRay: projection.pickRay, start: projection.start, update: projection.update, open, dispose() {
      depth.removeEventListener("change", chooseDepth);
      projection.dispose();
      close();
      dialog.removeEventListener("click", click);
      dialog.removeEventListener("keydown", keydown);
      chart.replaceChildren(); controls.replaceChildren(); guide.replaceChildren(); math.replaceChildren();
    } };
  };
  BL.timechainCurve = { create };
})();
