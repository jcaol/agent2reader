import { expect } from "vitest";

/** Processor time of this process, in milliseconds. Other programs do not add to it as they do to the clock. */
function cost(work: () => unknown): number {
  const start = process.cpuUsage();
  work();
  const { user, system } = process.cpuUsage(start);
  return (user + system) / 1000;
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Four times the text may cost four times the work; what goes back over it costs sixteen times as
 * much. The margin is in the middle. Processor time still has jumps (the collector and the compiler
 * run beside the work, a crowded machine has cold caches), so each size counts with the least it ever
 * took, and after a bad try the next one waits a little longer: only what is slow every time is slow.
 * The pause after each run is there because jsdom lets go of a document only then.
 */
export async function expectLinear<T>(make: (size: number) => T, work: (input: T) => unknown, size: number): Promise<void> {
  const least = async (n: number, runs: number) => {
    const input = make(n);
    let found = Infinity;
    for (let i = 0; i < runs; i++) {
      found = Math.min(found, cost(() => work(input)));
      await pause(0);
    }
    return found;
  };
  await least(size / 4, 2); // compiled first
  let [once, four] = [Infinity, Infinity];
  const seen: string[] = [];
  for (let i = 0; i < 5; i++) {
    await pause(i * 200);
    [once, four] = [Math.min(once, await least(size, 3)), Math.min(four, await least(size * 4, 1))];
    if (four < once * 9 + 60) return;
    seen.push(`${Math.round(once)} -> ${Math.round(four)} ms`);
  }
  expect.fail(`four times the text costs far more than four times as much: ${seen.join(", ")}`);
}

/**
 * For work that never ends when it is wrong, not for speed: `ms` has to be far more than it takes (a
 * hundred times, for something short), and far less than the wrong way of doing it would. The least of
 * some tries, further and further apart; one is enough when all is well.
 */
export async function expectWithin(work: () => unknown, ms: number, what: string): Promise<void> {
  const seen: number[] = [];
  for (let i = 0; i < 4; i++) {
    const took = cost(work);
    if (took < ms) return;
    seen.push(Math.round(took));
    // Hopeless, and the next try would take as long.
    if (took > ms * 4) break;
    await pause(100 * 2 ** i);
  }
  expect.fail(`${what}: ${seen.join(", ")} ms, each time more than ${ms}`);
}
