// Draws the pictures this app ships with: avatars, stickers, the lobby picture
// and the pictures of the sample quiz. Run `node scripts/draw.mjs` after a
// change; the files in public/ are its output.
import { writeFileSync } from "node:fs";

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;
const save = (path, text) => writeFileSync(new URL(`../public/${path}`, import.meta.url), text);

// Avatars: one head-and-shoulders recipe, sixteen animals ---------------------

const INK = "#1e1426";
const eyes = (y, dx = 12, r = 4.4) => `<circle cx="${50 - dx}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${50 + dx}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${51.4 - dx}" cy="${y - 1.5}" r="1.4" fill="#fff"/><circle cx="${51.4 + dx}" cy="${y - 1.5}" r="1.4" fill="#fff"/>`;
const mouth = (y, w = 7) => `<path d="M${50 - w} ${y}q${w} 5 ${w * 2} 0" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
const tri = (c, i) => `<path d="M20 44 21 10q1-4 5-1l24 19zM80 44 79 10q-1-4-5-1L50 28z" fill="${c}"/><path d="M26 34 27 18l12 11zM74 34 73 18 61 29z" fill="${i}"/>`;
const ball = (c, i, r, y) => `<circle cx="22" cy="${y}" r="${r}" fill="${c}"/><circle cx="78" cy="${y}" r="${r}" fill="${c}"/><circle cx="22" cy="${y}" r="${r * .55}" fill="${i}"/><circle cx="78" cy="${y}" r="${r * .55}" fill="${i}"/>`;
const oval = (c, rx = 33, ry = 28, cy = 52) => `<ellipse cx="50" cy="${cy}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
const CAST = {
  fox: ["#2a8c82", tri("#ee7a2b", "#5c2238") + '<path d="M50 22c22 0 37 15 35 32-2 16-20 27-35 28-15-1-33-12-35-28-2-17 13-32 35-32z" fill="#ee7a2b"/><path d="M15 54c14-4 28 2 35 20 7-18 21-24 35-20-2 16-20 27-35 28-15-1-33-12-35-28z" fill="#fff4e6"/><ellipse cx="50" cy="69" rx="5" ry="3.8" fill="#1e1426"/>' + eyes(51, 15) + mouth(75, 5)],
  panda: ["#d94a5b", ball("#241b3f", "#241b3f", 12, 28) + oval("#fff", 34, 29) + '<ellipse cx="35" cy="50" rx="9" ry="11" transform="rotate(24 35 50)" fill="#241b3f"/><ellipse cx="65" cy="50" rx="9" ry="11" transform="rotate(-24 65 50)" fill="#241b3f"/><g fill="#fff"><circle cx="36.500" cy="49" r="3.600"/><circle cx="63.500" cy="49" r="3.600"/></g><ellipse cx="50" cy="61" rx="5" ry="3.600" fill="#1e1426"/>' + mouth(68, 6)],
  frog: ["#e2a512", '<circle cx="31" cy="31" r="13" fill="#58b648"/><circle cx="69" cy="31" r="13" fill="#58b648"/><ellipse cx="50" cy="56" rx="37" ry="26" fill="#58b648"/><circle cx="31" cy="31" r="8.500" fill="#fff"/><circle cx="69" cy="31" r="8.500" fill="#fff"/>' + eyes(31, 19, 4.8) + '<circle cx="45" cy="53" r="1.600" fill="#2b6e25"/><circle cx="55" cy="53" r="1.600" fill="#2b6e25"/>' + mouth(63, 15)],
  owl: ["#5a6fd8", '<path d="M18 20q14 2 20 10h24q6-8 20-10 2 12-2 22 5 38-30 40-35-2-30-40-4-10-2-22z" fill="#96633c"/><circle cx="36" cy="49" r="14.500" fill="#ffe9c9"/><circle cx="64" cy="49" r="14.500" fill="#ffe9c9"/>' + eyes(49, 14, 6.4) + '<path d="m50 53 6 7-6 9-6-9z" fill="#f59a1b"/><path d="M38 76q3-4 6 0m0 0q3-4 6 0m0 0q3-4 6 0m0 0q3-4 6 0" fill="none" stroke="#6d4424" stroke-width="2.400"/>'],
  koala: ["#8a50c7", ball("#8f9bb0", "#f2c9d2", 18, 36) + oval("#a9b4c6", 31, 28) + eyes(50, 15) + '<rect x="43" y="48" width="14" height="20" rx="7" fill="#2f2b4a"/>' + mouth(73, 5)],
  duck: ["#3b7ddb", '<path d="M50 24c-8-2-10-10-4-16 0 6 4 8 8 6 0 4-2 8-4 10z" fill="#ffdb45"/><circle cx="50" cy="51" r="31" fill="#ffdb45"/>' + eyes(46, 14) + '<path d="M31 62q19-15 38 0 2 3-2 5-17 8-34 0-4-2-2-5z" fill="#f28a1d"/><path d="M33 63q17 6 34 0" fill="none" stroke="#b85c08" stroke-width="2.200" stroke-linecap="round"/>'],
  cat: ["#f06a5a", tri("#8b86a8", "#f2b8c2") + oval("#8b86a8", 34, 28) + '<path d="M50 24v13M41 26l2 9M59 26l-2 9" stroke="#5f5a80" stroke-width="3.600" stroke-linecap="round"/><ellipse cx="50" cy="65" rx="14" ry="10" fill="#f3eefc"/>' + eyes(50, 15) + '<path d="M46 60h8l-4 4z" fill="#f07f93"/><path d="M12 58l14 3M12 68l14-1M88 58l-14 3M88 68l-14-1" stroke="#f3eefc" stroke-width="2" stroke-linecap="round"/>' + mouth(67, 5)],
  penguin: ["#ffb02e", '<path d="M50 18c24 0 36 16 36 36 0 18-14 30-36 30S14 72 14 54c0-20 12-36 36-36z" fill="#2c3b70"/><path d="M50 42c5-9 26-9 26 9 0 17-12 27-26 27S24 68 24 51c0-18 21-18 26-9z" fill="#fff"/>' + eyes(51, 12) + '<path d="M42 58h16l-8 9z" fill="#f59a1b"/>'],
  lion: ["#2f9e8f", '<path d="M50 6l10 7 12-2 5 11 12 5-1 12 8 10-8 10 1 12-12 5-5 11-12-2-10 7-10-7-12 2-5-11-12-5 1-12-8-10 8-10-1-12 12-5 5-11 12 2z" fill="#b9551a"/><circle cx="29" cy="30" r="8" fill="#ffbd4a"/><circle cx="71" cy="30" r="8" fill="#ffbd4a"/>' + oval("#ffbd4a", 28, 27) + '<ellipse cx="50" cy="65" rx="13" ry="9" fill="#ffe7bd"/>' + eyes(49, 12) + '<path d="M44 58h12l-6 6z" fill="#7a3115"/>' + mouth(67, 5)],
  rabbit: ["#5f9be8", '<ellipse cx="36" cy="18" rx="8.500" ry="24" transform="rotate(-9 36 18)" fill="#f7ecf6"/><ellipse cx="64" cy="18" rx="8.500" ry="24" transform="rotate(9 64 18)" fill="#f7ecf6"/><ellipse cx="36" cy="19" rx="4" ry="16" transform="rotate(-9 36 19)" fill="#f5a9bd"/><ellipse cx="64" cy="19" rx="4" ry="16" transform="rotate(9 64 19)" fill="#f5a9bd"/>' + oval("#f7ecf6", 31, 26, 54) + eyes(51, 13) + '<path d="M46 59h8l-4 4z" fill="#ee7f9b"/><path d="M46.500 67h7v6h-7z" fill="#fff" stroke="#cdb8d6" stroke-width="1.200"/>' + mouth(66, 6)],
  bear: ["#3a6ea5", ball("#8a5a3b", "#c98f63", 11, 29) + oval("#8a5a3b", 34, 29) + '<ellipse cx="50" cy="64" rx="15" ry="11.5" fill="#e6c19c"/>' + eyes(48, 14) + '<ellipse cx="50" cy="59" rx="5.5" ry="4" fill="#1e1426"/>' + mouth(67, 5)],
  pig: ["#4aa36b", '<path d="M22 40 20 18q12-2 22 10zM78 40l2-22q-12-2-22 10z" fill="#ef8fa6"/>' + oval("#f7b3c2", 34, 29) + eyes(46, 16) + '<rect x="35" y="52" width="30" height="19" rx="9.500" fill="#ef8fa6"/><ellipse cx="44" cy="61.500" rx="2.600" ry="4" fill="#8f3b54"/><ellipse cx="56" cy="61.500" rx="2.600" ry="4" fill="#8f3b54"/>' + mouth(75, 4)],
  monkey: ["#e2a512", ball("#7a4a2b", "#eebf95", 13, 50) + oval("#7a4a2b", 32, 31, 50) + '<path d="M50 38c5-7 24-8 24 8 0 6-3 8-3 13 0 13-10 19-21 19s-21-6-21-19c0-5-3-7-3-13 0-16 19-15 24-8z" fill="#eebf95"/>' + eyes(48, 11) + '<ellipse cx="47" cy="59" rx="1.600" ry="1.200" fill="#7a4a2b"/><ellipse cx="53" cy="59" rx="1.600" ry="1.200" fill="#7a4a2b"/>' + mouth(66, 8)],
  mouse: ["#e76f51", '<circle cx="21" cy="29" r="18" fill="#a6adc4"/><circle cx="79" cy="29" r="18" fill="#a6adc4"/><circle cx="21" cy="29" r="11" fill="#f5b8c6"/><circle cx="79" cy="29" r="11" fill="#f5b8c6"/>' + oval("#bcc3d8", 30, 27, 54) + eyes(51, 13) + '<circle cx="50" cy="62" r="4.500" fill="#e8637f"/><path d="M14 60l16 2M14 70l16-2M86 60l-16 2M86 70l-16-2" stroke="#7f87a3" stroke-width="2" stroke-linecap="round"/>' + mouth(69, 5)],
  tiger: ["#2a8c82", ball("#f39a2e", "#fbd9b0", 11, 28) + oval("#f39a2e", 35, 29) + '<path d="M50 23v13M39 25l3 10M61 25l-3 10M15 46l12 3M14 57l12 1M85 46l-12 3M86 57l-12 1" stroke="#2b1a2f" stroke-width="4" stroke-linecap="round"/><ellipse cx="50" cy="65" rx="16" ry="11" fill="#fff4e6"/>' + eyes(50, 14) + '<path d="M44 58h12l-6 6z" fill="#e0607a"/>' + mouth(67, 6)],
  hedgehog: ["#8a50c7", '<path d="M50 12l7 9 10-6 3 11 12-1-1 12 11 4-5 11 8 8-9 7 3 11-12 2H23l-12-2 3-11-9-7 8-8-5-11 11-4-1-12 12 1 3-11 10 6z" fill="#6b4a3a"/><path d="M50 36c18 0 29 10 28 24-1 13-14 20-28 20s-27-7-28-20c-1-14 10-24 28-24z" fill="#f3d3ae"/>' + eyes(54, 13) + '<ellipse cx="50" cy="63" rx="5" ry="4" fill="#1e1426"/>' + mouth(70, 5)],
};

const LIGHT = {
  fox: "#ffd9b5", panda: "#c9ecd6", frog: "#e4f5a8", owl: "#cfd6ff", koala: "#ead7fa", duck: "#c3ecf2", cat: "#ffd0c2", penguin: "#cfe3f7",
  lion: "#ffe0a3", rabbit: "#efdcf5", bear: "#ffe3b8", pig: "#d3f0dc", monkey: "#fdf0b0", mouse: "#ffd9cc", tiger: "#c8efe9", hedgehog: "#e6d8fb",
};

/** Shoulders and head, in a box of 100 by 104. */
const critter = (k) => `<path d="M8 108c0-25 18-34 42-34s42 9 42 34z" fill="${CAST[k][0]}"/>${CAST[k][1]}`;

for (const k of Object.keys(CAST)) {
  save(`avatars/${k}.svg`, svg(100, 100, `<path d="M0 0h100v100H0z" fill="${LIGHT[k]}"/><g transform="translate(12 14) scale(.76 .83)">${critter(k)}</g>`));
}

// Stickers ---------------------------------------------------------------------

const face = (x, y, happy = true, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="-13" cy="0" r="5" fill="${INK}"/><circle cx="13" cy="0" r="5" fill="${INK}"/><circle cx="-11.500" cy="-1.700" r="1.600" fill="#fff"/><circle cx="14.500" cy="-1.700" r="1.600" fill="#fff"/><path d="M-9 ${happy ? 10 : 16}q9 ${happy ? 9 : -8} 18 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/></g>`;
const rays = (c) => Array.from({ length: 12 }, (_, i) => `<path d="M100 100 88-40h24z" fill="${c}" transform="rotate(${i * 30} 100 100)"/>`).join("");
const card = (bg, body) => svg(200, 200, `<path d="M0 0h200v200H0z" fill="${bg}"/>${body}`);

const STICKERS = {
  bullseye: card("#ffe9b0", `${rays("#ffdc85")}<circle cx="96" cy="106" r="66" fill="#e4312b"/><circle cx="96" cy="106" r="50" fill="#fff"/><circle cx="96" cy="106" r="34" fill="#e4312b"/><circle cx="96" cy="106" r="17" fill="#fff"/><path d="M98 104 164 38" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="m150 52-3-22 20-19 4 18 18 4-19 20z" fill="#2e76d2"/>`),
  fire: card("#2b1650", `${rays("#351d61")}<path d="M100 16c8 30 52 48 52 98 0 36-24 62-52 62s-52-26-52-62c0-22 12-34 22-48 2 12 6 18 14 22 0-28 4-52 16-72z" fill="#ff7a2b"/><path d="M101 74c4 20 27 28 27 56 0 22-12 36-28 36s-28-14-28-36c0-14 8-22 14-30 2 8 5 10 9 12 0-16 0-26 6-38z" fill="#ffd04a"/>${face(100, 128)}`),
  trophy: card("#dff0ff", `${rays("#cbe5fd")}<path d="M56 52H28c0 34 12 50 38 54M144 52h28c0 34-12 50-38 54" fill="none" stroke="#e8a202" stroke-width="12" stroke-linecap="round"/><path d="M50 32h100v36c0 40-20 62-50 62S50 108 50 68z" fill="#f4c430"/><path d="M64 32h16v84c-10-10-16-26-16-48z" fill="#ffe48a"/><path d="M90 128h20v24H90z" fill="#e8a202"/><path d="M62 152h76v22H62z" fill="#6b3fa0"/>${face(102, 70)}`),
  popcorn: card("#ffd9cc", `<g fill="#fff6d8" stroke="#f0cf7e" stroke-width="4"><circle cx="62" cy="68" r="20"/><circle cx="138" cy="68" r="20"/><circle cx="88" cy="50" r="22"/><circle cx="116" cy="50" r="22"/><circle cx="100" cy="72" r="22"/><circle cx="34" cy="38" r="13"/><circle cx="166" cy="30" r="13"/></g><path d="M46 78h108l-14 104H60z" fill="#fff"/><path d="M46 78h22l6 104H60zM90 78h20l-2 104H92zM132 78h22l-14 104h-14z" fill="#e4312b"/><circle cx="100" cy="130" r="28" fill="#fff"/>${face(100, 126, true, 0.9)}`),
  oops: card("#d3f0dc", `<ellipse cx="100" cy="168" rx="74" ry="10" fill="#a9d9ba"/><path d="M94 60c-4 40-40 60-68 88 30 8 52-4 70-26 0 24 2 38 12 50 14-12 16-28 12-50 18 18 34 24 58 18-26-22-54-40-62-80z" fill="#ffdb45"/><path d="M96 74c0 18-4 32-14 46M108 74c2 18 8 32 20 44" fill="none" stroke="#e2b21f" stroke-width="5" stroke-linecap="round"/><path d="M90 40h20l4 26H88z" fill="#ffdb45"/><path d="M90 26h18l2 16H90z" fill="#7a4a2b"/>${face(102, 92, false, 0.85)}`),
  cloud: card("#c9d6ea", `<g stroke="#2e76d2" stroke-width="9" stroke-linecap="round"><path d="M58 146l-8 20M92 150l-8 24M126 150l-8 24M156 146l-8 20"/></g><path d="M50 136c-22 0-36-14-36-32s14-32 34-32c4-26 24-42 50-42 24 0 42 14 48 36 24 0 40 14 40 35s-16 35-38 35z" fill="#fff"/><path d="M50 136c-22 0-36-14-36-32q2 18 40 18h96q34 0 36-20c0 21-16 34-38 34z" fill="#dfe6f2"/>${face(102, 92, false)}`),
};
for (const [id, text] of Object.entries(STICKERS)) save(`stickers/${id}.svg`, text);

// A house at night: the lobby picture and two questions of the sample quiz -----

const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function skyline(seed, H, wall, lit, lo, hi, chance) {
  const r = random(seed);
  let x = -20, body = "", on = "";
  while (x < 1220) {
    const w = 70 + r() * 90, h = lo + r() * (hi - lo), y = H - h, k = r();
    body += `M${x | 0} ${H}V${y | 0}${k < 0.3 ? `l${(w / 2) | 0} -34l${(w / 2) | 0} 34` : k < 0.55 ? `h${(w * 0.25) | 0}v-26h${(w * 0.3) | 0}v26H${(x + w) | 0}` : `H${(x + w) | 0}`}V${H}z`;
    for (let yy = y + 22; yy < H - 30; yy += 32) for (let xx = x + 13; xx < x + w - 20; xx += 25) if (r() < chance) on += `M${xx | 0} ${yy | 0}h12v16h-12z`;
    x += w + (r() < 0.3 ? 14 : 0);
  }
  return `<path d="${body}" fill="${wall}"/><path d="${on}" fill="${lit}"/>`;
}

function night(w, h, seed) {
  const r = random(seed);
  const stars = Array.from({ length: 60 }, () => `<circle cx="${(r() * w) | 0}" cy="${(r() * h * 0.6) | 0}" r="${(0.8 + r() * 1.6).toFixed(1)}"/>`).join("");
  return `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#190b3b"/><stop offset="1" stop-color="#4a2480"/></linearGradient></defs><path d="M0 0h${w}v${h}H0z" fill="url(#sky)"/><g fill="#fff" opacity=".7">${stars}</g><path d="M${w - 142} 34a36 36 0 1 0 30 56 30 30 0 0 1-30-56z" fill="#ffe9a8"/>`;
}

/** One window, 96 by 84; `who` is an animal, true for an empty lit room, or nothing for a dark one. */
function pane(x, y, who, glow) {
  const lit = Boolean(who);
  return `<g transform="translate(${x} ${y})"><path d="M-6-6h108v96H-6z" fill="#7d4fb6"/><svg width="96" height="84" viewBox="0 0 96 84"><path d="M0 0h96v84H0z" fill="${lit ? glow : "#22113a"}"/>${lit ? `<path d="M0 0h22q2 40-14 84H0zM96 0H74q-2 40 14 84h8z" fill="#1e1426" opacity=".16"/>` : `<path d="M10 0 40 0 0 40V10z" fill="#fff" opacity=".07"/>`}${typeof who === "string" ? `<g transform="translate(13 10) scale(.7 .74)">${critter(who)}</g>` : ""}</svg><path d="M-10 90h116v9H-10z" fill="#f4c430"/></g>`;
}

const GLOW = ["#ffcf6b", "#ffb8a1", "#a9d6ff", "#c8ecb4", "#e2c5ff"];

save("theme/banner.svg", svg(1200, 420, `${night(1200, 420, 77)}${skyline(11, 420, "#3a1c5c", "#6a4296", 150, 330, 0.3)}<path d="M210 420V70h780v350z" fill="#5b3192"/><path d="M190 52h820v24H190z" fill="#43206f"/><path d="M210 246h780v8H210z" fill="#4d2880"/>${["fox", "owl", "panda", "cat", "frog", "penguin", "rabbit", "koala", "lion", "duck"]
  .map((k, i) => pane(258 + (i % 5) * 147, 108 + Math.floor(i / 5) * 172, k, GLOW[(i * 3) % 5]))
  .join("")}<path d="M330 52V18h54v34z" fill="#43206f"/><path d="M322 10h70v12h-70z" fill="#5b3192"/>`));

// How many windows are lit? Seven of fifteen.
const LIT = [1, 0, 1, 0, 0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0];
save("samples/windows.svg", svg(900, 560, `${night(900, 560, 41)}${skyline(29, 560, "#3a1c5c", "#3a1c5c", 150, 300, 0)}<path d="M80 560V60h740v500z" fill="#5b3192"/><path d="M62 42h776v24H62z" fill="#43206f"/>${LIT.map((on, i) => pane(124 + (i % 5) * 139, 104 + Math.floor(i / 5) * 146, on ? true : null, GLOW[0])).join("")}`));

// Whose shadow is it? Not the cat's, whatever the ears say.
const curtain = (open, body) => svg(900, 560, `<path d="M0 0h900v560H0z" fill="#ffcf6b"/><circle cx="450" cy="300" r="230" fill="#ffe3a3"/>${body}<path d="M0 0h${open}q60 300-${open} 560zM900 0h-${open}q-60 300 ${open} 560z" fill="#8a2f6b"/><path d="M0 0h900v44H0z" fill="#6b1f52"/><path d="M0 520h900v40H0z" fill="#a8642f"/>`);
save("samples/shadow.svg", curtain(200, `<g transform="translate(250 104) scale(4)" ><g style="filter:brightness(0)" opacity=".86">${critter("owl")}</g></g>`));
save("samples/shadow-answer.svg", curtain(120, `<g transform="translate(250 104) scale(4)">${critter("owl")}</g>`));
