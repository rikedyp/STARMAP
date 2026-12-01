// Builds the APL expression for #.Starmap.AnimatedSvg from form parameters. Every value is
// checked to be a finite number in range and formatted by aplNumber, so the expression contains
// only digits, '.', '¯', spaces, parentheses and the fixed function name.

// A finite number in APL notation: high minus for negatives, plain decimals, no exponent.
export function aplNumber(x) {
  if (typeof x !== "number" || !Number.isFinite(x)) throw new RangeError(`Not a finite number: ${x}`);
  if (Math.abs(x) >= 1e21) throw new RangeError(`Number too large: ${x}`);
  if (Object.is(x, -0)) x = 0;
  let text = String(Math.abs(x));
  const exp = /^(\d)(?:\.(\d+))?e-(\d+)$/.exec(text);
  if (exp) text = `0.${"0".repeat(Number(exp[3]) - 1)}${exp[1]}${exp[2] ?? ""}`;
  return (x < 0 ? "¯" : "") + text;
}

function number(name, x, lo, hi) {
  if (typeof x !== "number" || !Number.isFinite(x)) throw new RangeError(`${name} must be a finite number`);
  if (x < lo || x > hi) throw new RangeError(`${name} must be between ${lo} and ${hi}`);
  return x;
}

function integer(name, x, lo, hi) {
  number(name, x, lo, hi);
  if (!Number.isInteger(x)) throw new RangeError(`${name} must be a whole number`);
  return x;
}

function date(name, value) {
  if (!Array.isArray(value) || value.length !== 3) throw new RangeError(`${name} must be month, day and year`);
  const [m, d, y] = value;
  return [integer(`${name} month`, m, 1, 12), integer(`${name} day`, d, 1, 31), integer(`${name} year`, y, -9999, 9999)];
}

const key = ([m, d, y]) => (y * 100 + m) * 100 + d;

// params: { start: [m, d, y], end: [m, d, y], time, lat, long, fps, hires, skip }
export function animatedSvgCall(params) {
  const start = date("Start date", params.start);
  const end = date("End date", params.end);
  if (key(end) < key(start)) throw new RangeError("End date must not be before the start date");
  const time = number("Time", params.time, 0, 24);
  const lat = number("Latitude", params.lat, -90, 90);
  const long = number("Longitude", params.long, -180, 180);
  const fps = integer("Frames per second", params.fps, 1, 30);
  const hires = integer("Large display", params.hires, 0, 1);
  if (params.skip !== 1 && params.skip !== 2) throw new RangeError("Skip must be 1 or 2");
  const v = (xs) => xs.map(aplNumber).join(" ");
  return `(${v([fps, hires, params.skip])})#.Starmap.AnimatedSvg (${v(start)})(${v(end)}) ${v([time, lat, long])}`;
}
