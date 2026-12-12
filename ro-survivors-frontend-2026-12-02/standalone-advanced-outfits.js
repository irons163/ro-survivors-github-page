import { glastAdvancement } from "./standalone-glast-heim-story.js";

// Coordinates are measured from the existing body sheet's neck attachment.
// Each cut has an upper edge for the collar and shoulders and a lower hem.
const cuts = {
  plate: {
    shoulders: [[-4, 3], [-10, 4], [-14, 8], [-13, 14], [-10, 15]],
    hem: [[-8, 26], [-9, 33], [-3, 36], [0, 32]],
  },
  tabard: {
    shoulders: [[-4, 2], [-11, 5], [-14, 9], [-12, 15], [-9, 15]],
    hem: [[-7, 25], [-8, 40], [-3, 43], [0, 42]],
  },
  mantle: {
    shoulders: [[-4, 0], [-9, 3], [-13, 7], [-13, 13], [-9, 17]],
    hem: [[-10, 23], [-11, 34], [-6, 38], [0, 34]],
  },
  vest: {
    shoulders: [[-4, 2], [-9, 4], [-12, 8], [-9, 15], [-8, 17]],
    hem: [[-7, 23], [-9, 30], [-5, 32], [0, 29]],
  },
  capelet: {
    shoulders: [[-4, 1], [-10, 3], [-14, 7], [-15, 13], [-11, 17]],
    hem: [[-9, 25], [-6, 28], [-3, 25], [0, 27]],
  },
  shawl: {
    shoulders: [[-4, 3], [-9, 5], [-13, 9], [-12, 13], [-8, 16]],
    hem: [[-7, 23], [-10, 26], [-6, 31], [0, 28]],
  },
  wrap: {
    shoulders: [[-4, 3], [-8, 4], [-11, 8], [-9, 14], [-8, 15]],
    hem: [[-7, 23], [-10, 26], [-6, 31], [0, 30]],
  },
  apron: {
    shoulders: [[-4, 4], [-10, 6], [-11, 9], [-9, 14], [-8, 17]],
    hem: [[-9, 23], [-10, 39], [-6, 42], [0, 41]],
  },
};

// Original costume pieces. Colors run from outline through cloth and trim to highlight.
const outfits = {
  lord_knight: ["plate", ["#35232e", "#632938", "#a23e46", "#dc9b55", "#ffdf9b"], ["..+.+..", ".+###+.", "++###++", ".+###+.", "..+#+..", "...+..."], "armor"],
  paladin: ["plate", ["#30334e", "#405681", "#7186b0", "#ceab68", "#fdf0bf"], ["...+...", "..+#+..", ".+###+.", "+#####+", ".+###+.", "..+#+..", "...+..."], "armor"],
  high_wizard: ["mantle", ["#282744", "#422d68", "#644997", "#77ccca", "#d5ffef"], ["..+....", ".+.....", "++...+.", "+##.+++","++##.+.",".+++..."], "split"],
  professor: ["mantle", ["#382d36", "#70434d", "#a55c5a", "#e6a970", "#fae0ab"], ["+++++++", "+#...#+", "+#.+.#+", "+#...#+", "+++++++"], "stole"],
  sniper: ["vest", ["#293b34", "#3f5741", "#62845d", "#c9ab68", "#f1dc9b"], ["....++.", "..+++#.", "++##+..", "..#+...", ".#+....", "#+....."], "strap"],
  clown: ["capelet", ["#3e2e4d", "#663d7c", "#327c82", "#e99856", "#fbddb2"], ["+...+..", "#+.+#+.", "+...+#.", "..+....", ".+#+.+.", "..+...."], "split"],
  gypsy: ["shawl", ["#492a49", "#813c66", "#b95d81", "#eeb35e", "#fff0b6"], ["...+...", "+++#+++", ".+###+.", "..+#+..", ".++++.", ".#...#."], "fringe"],
  high_priest: ["tabard", ["#3f415b", "#6e8599", "#d8e2df", "#d2a35d", "#fff3bb"], ["..+.+..", ".+#.#+.", "++++++", "..+#+..", "...+..."], "stole"],
  champion: ["wrap", ["#40282e", "#794344", "#b65d4d", "#dfad64", "#f9da97"], [".....++", "...++#+", ".++##+.", ".+##+..", ".+##+..", "++#+..."], "binding"],
  assassin_cross: ["plate", ["#252b38", "#353e53", "#535269", "#74bba9", "#c8f5d8"], ["+.....+", ".#...#.", "..+.+..", "...#...", "..+.+..", ".#...#.", "+.....+"], "split"],
  stalker: ["shawl", ["#293333", "#3f5451", "#687858", "#be8980", "#edd4aa"], ["..++++.", ".+#....", "+#+.++.", ".+###+.", "..+++.."], "strap"],
  whitesmith: ["apron", ["#352f2f", "#59483a", "#84684e", "#cd9a61", "#f6d396"], ["..+++..", ".+###+.", "...#...", "...#...", "..+++..", ".+++++."], "armor"],
  creator: ["apron", ["#243942", "#3c6566", "#5a9790", "#a8c56a", "#edf5b3"], ["..+++..", "...#...", "..+#+..", ".+###+.", ".+#.#+.", "..+++.."], "pouches"],
};

// These index ramps belong to the cloth in the shipped indexed body atlases.
// Keep the original shading and blend the livery with the selected dye.
const fabricIndices = {
  lord_knight: { m: [[24,31]], f: [[56,63]] },
  paladin: { m: [[64,71]], f: [[64,71]] },
  high_wizard: { m: [[8,15]], f: [[56,63]] },
  professor: { m: [[24,31]], f: [[16,23]] },
  sniper: { m: [[56,63]], f: [[16,23]] },
  clown: { m: [[56,63]] },
  gypsy: { f: [[16,23],[72,79]] },
  high_priest: { m: [[16,23]], f: [[64,71]] },
  champion: { m: [[16,23]], f: [[24,31]] },
  assassin_cross: { m: [[64,71],[88,95]], f: [[88,95]] },
  stalker: { m: [[16,23]], f: [[48,55]] },
  whitesmith: { m: [[40,47]], f: [[40,47]] },
  creator: { m: [[16,23],[64,71]], f: [[72,79]] },
};

export function advancedOutfit(job, gender) {
  if (typeof job !== "string" || (gender !== "m" && gender !== "f")) return undefined;
  const body = job.endsWith("_peco") ? job.slice(0, -5) : job;
  const id = glastAdvancement({ job: body, look: { gender } })?.id;
  return id && outfits[id] ? id : undefined;
}

export function advancedOutfitPalette(original, { id, gender }, dyed) {
  const fabric = fabricIndices[id]?.[gender];
  if (!fabric) return original;
  const color = hex => [1,3,5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16));
  const shade = color(outfits[id][1][1]);
  const highlight = color(outfits[id][1][2]);
  const palette = new Uint8ClampedArray(original);
  const strength = dyed ? 0.35 : 0.67;
  for (const [first, last] of fabric) {
    for (let index = first; index <= last; index++) {
      const base = index * 4;
      const brightness = (last - index) / (last - first);
      for (let channel = 0; channel < 3; channel++) {
        const tint = shade[channel] + (highlight[channel] - shade[channel]) * brightness;
        palette[base + channel] = original[base + channel] * (1 - strength) + tint * strength;
      }
    }
  }
  return palette;
}

function shape(context, color, points) {
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.closePath();
  context.fill();
}

function line(context, color, points, width = 1) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.stroke();
}

function mirror(points) {
  return points.map(([x, y]) => [-x, y]);
}

function crest(context, design, trim, light, x, y) {
  for (const [row, pixels] of design.entries()) {
    for (const [column, pixel] of [...pixels].entries()) {
      if (pixel === ".") continue;
      context.fillStyle = pixel === "#" ? light : trim;
      context.fillRect(x + column, y + row, 1, 1);
    }
  }
}

function drawOutfit(context, [cut, [outline, shadow, cloth, trim, light], mark, style], back, side) {
  const { shoulders, hem } = cuts[cut];
  const half = [...shoulders, ...hem];
  shape(context, outline, [...half, ...mirror(half).reverse()]);
  shape(context, cloth, [[-4, 4], [-10, 6], [-12, 9], [-9, 14], [-7, 20],
    ...hem.map(([x, y]) => [x + 1, y - 1]), ...mirror(hem).reverse().map(([x, y]) => [x - 1, y - 1]),
    [7, 20], [9, 14], [12, 9], [10, 6], [4, 4]]);
  shape(context, shadow, [[4, 4], [10, 6], [12, 9], [9, 14], [7, 20],
    ...mirror(hem).map(([x, y]) => [x - 1, y - 1]), [2, 22]]);
  line(context, trim, shoulders.slice(0, 4));
  line(context, trim, mirror(shoulders.slice(0, 4)));
  line(context, shadow, [[-8, 14], [-6, 22], [0, hem.at(-1)[1] - 3]]);
  line(context, trim, [...hem.slice(1), ...mirror(hem.slice(1)).reverse()]);
  if (back) {
    line(context, shadow, [[-5, 8], [0, 10], [5, 8]]);
    line(context, trim, [[0, 9], [0, hem.at(-1)[1] - 5]]);
  } else if (style === "stole") {
    shape(context, trim, [[-3, 5], [-1, 6], [-2, 28], [-5, 33], [-6, 30]]);
    shape(context, trim, [[3, 5], [1, 6], [2, 28], [5, 33], [6, 30]]);
  } else if (style === "strap" || style === "binding") {
    line(context, outline, [[-8, 8], [7, 24]], 4);
    line(context, trim, [[-8, 8], [7, 24]], style === "binding" ? 3 : 2);
  } else if (style === "split") {
    shape(context, shadow, [[-4, 6], [-2, 8], [3, 24], [-3, 29], [-7, 19]]);
    line(context, light, [[-4, 6], [-2, 8], [3, 24]]);
  } else {
    line(context, shadow, [[-7, 23], [0, 24], [8, 23]], 3);
    line(context, trim, [[-7, 22], [0, 23], [8, 22]]);
  }
  if (style === "armor") {
    for (const x of [-10, 7]) {
      shape(context, shadow, [[x - 2, 7], [x + 2, 6], [x + 5, 8], [x + 4, 12], [x, 13]]);
      line(context, light, [[x - 1, 7], [x + 2, 7], [x + 4, 9]]);
    }
  }
  if (!back && style === "pouches") {
    for (const x of [-7, 5]) {
      shape(context, outline, [[x - 1, 19], [x + 2, 19], [x + 2, 22], [x + 4, 26], [x + 2, 29], [x - 1, 29], [x - 2, 27], [x - 2, 24]]);
      line(context, light, [[x, 23], [x, 27], [x + 2, 27]]);
    }
  }
  if (style === "fringe") {
    for (const x of [-7, -3, 1, 5]) {
      context.fillStyle = trim;
      context.fillRect(x, 25 + Math.abs(x + 1) % 3, 2, 3);
      context.fillStyle = light;
      context.fillRect(x, 26 + Math.abs(x + 1) % 3, 1, 1);
    }
  }
  crest(context, mark, trim, light, side ? -4 : -3, back ? 15 : 11);
}

// Paint the original pieces once, before the body atlas is uploaded.
// The native body, head, equipment and mount still share their existing frames.
export function paintAdvancedOutfit(context, sheet, id, mounted) {
  const outfit = outfits[id];
  if (!outfit) return;
  const frames = new Set();
  for (const [action, { dirs }] of Object.entries(sheet.actions)) {
    dirs.forEach((poses, direction) => {
      for (const [frame, anchorX, anchorY] of poses) {
        const box = sheet.frames[frame];
        if (!box || frames.has(frame)) continue;
        const [x,y,w,h,ox,oy] = box;
        if (w < 10 || h < 10) continue;
        frames.add(frame);
        const back = direction >= 3 && direction <= 5;
        const side = direction === 2 || direction === 6;
        const diagonal = direction % 2 === 1;
        const turn = direction < 4 ? -1 : 1;
        const facingX = diagonal || side ? -turn * (side ? 4 : 2) : 0;
        // Rear poses use the lifted, laterally displaced native head anchor.
        const neckX = ox + anchorX + (back ? direction === 5 ? 11 : -11 : 0);
        const neckY = oy + anchorY + (back ? 17 : 0);
        const lying = action === "dead" && w > h + 8;
        const breadth = side ? 0.65 : diagonal ? 0.84 : 1;
        context.save();
        context.beginPath();
        context.rect(x, y, w, h);
        context.clip();
        context.globalCompositeOperation = "source-atop";
        context.translate(x + neckX + facingX, y + neckY);
        if (lying) context.rotate(neckX < w / 2 ? -Math.PI / 2 : Math.PI / 2);
        context.scale(Math.min(1, (lying ? h : w) / 34) * breadth, mounted ? 0.54 : action === "sit" || lying ? 0.78 : 1);
        drawOutfit(context, outfit, back, side);
        context.restore();
      }
    });
  }
}
