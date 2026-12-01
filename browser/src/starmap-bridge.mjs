// Generates the animated SVG in the guest over a RIDE session. The SVG (85 KB and more) and any
// APL error message come back as files in the files mount, not as session output, which also
// carries AnimatedSvg's progress lines: the expression writes out/<n>.svg on success and
// out/<n>.err with ⎕DMX.Message on an APL error. The interpreter runs one execution at a time,
// so calls are queued.
import { animatedSvgCall } from "./apl-expr.mjs";

const DIR = "out";

export function createBridge({ session, files }) {
  let queue = Promise.resolve();
  let count = 0;

  async function run(call) {
    const stem = `${DIR}/${++count}`;
    files.mkdirp(`/${DIR}`);
    const expression = `{0::_←(⊂⎕DMX.Message)⎕NPUT'${stem}.err' 1 ⋄ _←(⊂${call})⎕NPUT'${stem}.svg' 1}⍬`;
    let output;
    try {
      output = await session.execute(expression);
    } catch (error) {
      return { error: error.message };
    }
    const take = (ext) => {
      const path = `/${stem}.${ext}`;
      if (!files.exists(path)) return undefined;
      const text = files.readText(path);
      files.rm(path);
      // ⎕NPUT ends the text it writes with a line ending; the result is the text without it.
      return text.endsWith("\n") ? text.slice(0, -1) : text;
    };
    const svg = take("svg");
    const error = take("err");
    if (svg !== undefined) return { svg };
    if (error !== undefined) return { error };
    return { error: `No result from the interpreter${output?.trim() ? `: ${output.trim()}` : ""}` };
  }

  function generateSvg(params) {
    let call;
    try {
      call = animatedSvgCall(params);
    } catch (error) {
      return Promise.resolve({ error: error.message });
    }
    const result = queue.then(() => run(call));
    queue = result.catch(() => {});
    return result;
  }

  return { generateSvg };
}
