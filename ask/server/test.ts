// ASK_NO_SERVE=1 deno run --allow-read --allow-env ask/server/test.ts   (no network, no key: the model is a stand-in)
import { ask, matchAreas, refugeResults } from "./index.ts";
const d = JSON.parse(Deno.readTextFileSync(new URL("../hunt-results.json", import.meta.url)));
let n = 0; const ok = (c: unknown, m: string) => { if (!c) throw new Error("FAIL " + m); n++; };

ok(matchAreas(d, ["Yolo Bypass"]).ids.join() === "yolo", "yolo by name");
ok(matchAreas(d, ["gray lodge wildlife area"]).ids.length === 1, "gray lodge with suffix");
ok(matchAreas(d, ["Narnia"]).unknown.length === 1, "unknown area reported");
const day = refugeResults(d, { areas: ["yolo"], from: "2026-12-12", to: "2026-12-12" }) as any;
const row = d.rows.yolo.find((r: any) => r[0] === "2026-12-12");
ok(day.areas[0].days[0].hunters === row[1] && day.areas[0].days[0].ducks === row[2], "day matches the file");
const all = refugeResults(d, { from: "2026-12-12", to: "2026-12-13" }) as any;
ok(all.areas.length > 10 && all.areas[0].birds_per_hunter >= all.areas[1].birds_per_hunter && !all.areas[0].days, "all areas ranked, totals only");
ok((refugeResults(d, { areas: ["yolo"], from: "2099-01-01", to: "2099-01-02" }) as any).note, "future range says not posted");
ok((refugeResults(d, { from: "x", to: "y" }) as any).error, "bad dates rejected");

// A stand-in model: first asks for the tool, then answers from the tool result with a web citation.
const seen: any[] = [];
const fake = { beta: { messages: { create: (p: any) => { seen.push(structuredClone(p));
  if (seen.length === 1) return Promise.resolve({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "refuge_results", input: { areas: ["yolo"], from: "2026-12-12", to: "2026-12-12" } }], usage: { input_tokens: 1, output_tokens: 1 } });
  const res = JSON.parse(p.messages.at(-1).content[0].content);
  return Promise.resolve({ stop_reason: "end_turn", content: [{ type: "text", text: `Yolo had ${res.areas[0].hunters} hunters \u2014 fine.`, citations: [{ type: "web_search_result_location", url: "https://wildlife.ca.gov/x", title: "CDFW" }, { type: "web_search_result_location", url: "javascript:alert(1)", title: "bad" }] }], usage: { input_tokens: 2, output_tokens: 2, server_tool_use: { web_search_requests: 1 } } });
} } } };
const out = await ask(fake as any, d, { question: "yolo last saturday", history: [{ role: "user", text: "hi" }, { role: "assistant", text: "hello" }], forecast: "Sat 12/26, 2.4, birds a gun", spots: 'SPOT "North pond"\n  2026-12-26: 2.4 birds a gun', today: "2026-12-22" });
ok(out.answer === `Yolo had ${row[1]} hunters, fine.`, "answer uses the tool result, em dash removed: " + out.answer);
ok(out.sources.length === 1 && out.sources[0].url === "https://wildlife.ca.gov/x", "only https sources kept");
ok(seen[0].messages.length === 3 && seen[0].messages[2].content.includes("Sat 12/26") && seen[0].messages[2].content.includes("2026-12-22") && seen[0].messages[2].content.includes('SPOT "North pond"'), "history, forecast, spots and date passed");
ok(seen[1].messages[3].role === "assistant" && seen[1].messages[4].content[0].tool_use_id === "t1", "tool result sent back");
ok(seen[0].tool_choice === undefined && seen[0].thinking === undefined && seen[0].fallbacks === "default", "request shape");
const ref = await ask({ beta: { messages: { create: () => Promise.resolve({ stop_reason: "refusal", content: [], usage: {} }) } } } as any, d, { question: "x" });
ok(/can't help/.test(ref.answer), "refusal handled");
let loops = 0; let threw = false;
try { await ask({ beta: { messages: { create: () => { loops++; return Promise.resolve({ stop_reason: "pause_turn", content: [{ type: "server_tool_use", id: "s", name: "web_search", input: {} }], usage: {} }); } } } } as any, d, { question: "x" }); } catch { threw = true; }
ok(loops === 6 && threw, "paused turn is capped at 6 requests and fails closed");
console.log(n + " server checks passed");
