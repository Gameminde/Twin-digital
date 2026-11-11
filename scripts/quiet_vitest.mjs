// Strips ANSI and prints only failures plus the summary. Vitest's default reporter dumps
// the full rendered HTML on a `toContain` miss, which is 80 kB per failure.
let raw = "";
process.stdin.on("data", (chunk) => (raw += chunk));
process.stdin.on("end", () => {
  const text = raw.replace(/\x1b\[[0-9;]*m/g, "");
  const start = text.indexOf("Failed Tests");
  if (start >= 0) {
    const block = text.slice(start, start + 4000);
    console.log(block.split("\n").filter((line) => line.length < 400).join("\n"));
  }
  const summary = text.indexOf(" Test Files");
  console.log(summary >= 0 ? text.slice(summary) : text.slice(-1500));
});
