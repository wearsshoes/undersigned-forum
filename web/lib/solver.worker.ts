import { solvePart } from "@forum/core/client";
onmessage = async (e: MessageEvent<{ seed: Uint8Array; part: number; tries: number }>) => { const { seed, part, tries } = e.data; postMessage({ part, n: await solvePart(seed, part, tries) }); };
