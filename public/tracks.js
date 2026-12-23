// Draws the track diagram from the measured position of the three route plates, so the lines
// always meet them whatever the text length. Wide screens: the signal enters from the left
// and fans out. Narrow screens: it comes down the left side and branches to each plate.
const SVG = "http://www.w3.org/2000/svg";
const TARGET_TILE = 44;

export function drawTracks({ board, field, svg, routes }, { selected = -1, outcome = null, waiting = false, animate = false } = {}) {
  const plates = [...routes.children];
  if (plates.length !== 3) return;
  const width = plates[0].offsetLeft;
  const centres = plates.map((plate) => plate.offsetTop + plate.offsetHeight / 2);
  const step = centres[1] - centres[0];
  const wide = width > 200;
  // On wide screens the tile divides the distance between plates: every line runs through tile centres.
  const tile = wide ? step / Math.round(step / TARGET_TILE) : TARGET_TILE;

  const origin = field.getBoundingClientRect();
  const panel = board.getBoundingClientRect();
  board.style.setProperty("--tile", `${tile}px`);
  board.style.setProperty("--tile-x", `${origin.left - panel.left - board.clientLeft}px`);
  board.style.setProperty("--tile-y", `${origin.top - panel.top - board.clientTop + centres[1] - tile / 2}px`);

  svg.setAttribute("viewBox", `0 0 ${width} ${field.offsetHeight}`);
  svg.setAttribute("width", width);
  svg.setAttribute("height", field.offsetHeight);
  svg.replaceChildren();

  const signalX = wide ? width - tile * 1.6 : width - 20;
  const lines = centres.map((y, index) => {
    if (!wide) {
      const x = 15;
      const bend = 16;
      return [[x, 0], [x, y - bend], [x + bend, y], [width, y]];
    }
    const middle = centres[1];
    if (index === 1) return [[0, middle], [width, middle]];
    const turn = tile * (index === 0 ? 1 : 2);
    const run = Math.min(Math.abs(y - middle), signalX - tile - turn);
    return [[0, middle], [turn, middle], [turn + run, y], [width, y]];
  });

  const layer = (name) => svg.appendChild(node("g", { class: name }));
  const [casing, rail, windows, lit, signals] = ["casing", "rail", "windows", "lit", "signals"].map(layer);
  for (const points of lines) {
    casing.append(node("path", { d: path(points) }));
    rail.append(node("path", { d: path(points) }));
    windows.append(node("path", { d: path(points), "stroke-dasharray": `${tile * 0.42} ${tile * 0.58}`, "stroke-dashoffset": -tile * 0.29 }));
  }

  if (waiting) {
    const reach = wide ? [[0, centres[1]], [tile, centres[1]]] : [[15, 0], [15, Math.max(tile, centres[0] - 16)]];
    light(lit, reach, tile, true);
  } else if (selected >= 0) {
    const y = centres[selected];
    const stop = wide ? signalX - 14 : signalX - 8;
    const points = [...lines[selected]];
    if (outcome === "hold") points[points.length - 1] = [stop, y];
    light(lit, points, tile, animate);
    if (outcome === "hold") {
      signals.append(node("path", { class: "stop-bar", d: `M${stop + 3} ${y - 15}V${y + 15}` }));
    }
  }

  centres.forEach((y, index) => {
    const state = index === selected && !waiting ? outcome : "off";
    const size = wide ? 9 : 6.5;
    const head = node("g", { class: `signal ${state}`, transform: `translate(${signalX} ${y - (wide ? 32 : 26)})` });
    head.append(
      node("rect", { x: -size * 2.7, y: -size * 1.5, width: size * 5.4, height: size * 3, rx: size * 1.5 }),
      node("circle", { class: "red", cx: -size * 1.2, r: size }),
      node("circle", { class: "green", cx: size * 1.2, r: size }),
    );
    signals.append(head);
  });
}

// One stroke per tile, so the route lights up tile by tile.
function light(layer, points, tile, animate) {
  const d = path(points);
  layer.append(node("path", { class: "bed", d }));
  const length = points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0);
  for (let from = 0, index = 0; from < length - 1; from += tile, index += 1) {
    const lamp = node("path", { class: animate ? "lamp appears" : "lamp", d, "stroke-dasharray": `${Math.min(tile, length - from) - 2} ${length + tile}`, "stroke-dashoffset": -from });
    if (animate) lamp.style.animationDelay = `${index * 60}ms`;
    layer.append(lamp);
  }
}

const path = (points) => points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

function node(name, attributes) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}
