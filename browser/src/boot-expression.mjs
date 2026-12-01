// The expression, run over RIDE from the guest's working folder, that loads the sources staged
// under `dir` (see stage.mjs) and leaves only #.sm and #.Starmap behind. Used by the snapshot
// build and by the page when the interpreter starts without the snapshot.
export const bootExpression = (dir) =>
  `2⎕FIX'file://${dir}/scripts/Load.aplf' ⋄ 2⎕FIX'file://${dir}/browser/apl/Boot.aplf' ⋄ ` +
  `Boot'${dir}' ⋄ ⎕EX¨'Load' 'Boot'`;

// The folder, in the guest's working folder and in dist/, that holds the staged sources.
export const STAGE = "starmap";
