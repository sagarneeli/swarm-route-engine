// Stands in for OpenRouter. The question picks the behavior, such as "stub:429".
import { createServer } from "node:http";

let aborted = 0;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

createServer(async (req, res) => {
  if (req.url === "/aborted") return res.end(String(aborted));
  let body = "";
  for await (const chunk of req) body += chunk;
  const { messages, stream, provider, models } = JSON.parse(body);
  const prompt = messages.map((m) => m.content).join("\n");
  const mode = prompt.match(/stub:([\w-]+)/)?.[1] ?? "valid";
  if (!stream || req.headers.authorization !== "Bearer test-key") return res.writeHead(401).end();
  // Visitors are promised that their questions are not collected.
  if (provider?.data_collection !== "deny" || models?.join() !== "first,second") return res.writeHead(400).end();
  if (mode === "429") return res.writeHead(429).end("{}");

  res.writeHead(200, { "content-type": "text/event-stream" });
  let closed = false;
  res.on("close", () => {
    closed = true;
    if (!res.writableFinished) aborted++;
  });
  const say = (content) => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
  res.write(": OPENROUTER PROCESSING\n\n");

  const fact = (id) => prompt.match(new RegExp(`^${id}: (.*)\\.$`, "m"))[1];
  if (mode === "timeout") return;
  if (mode === "malformed") {
    res.write("data: {oops\n\n");
  } else if (mode === "unknown-citation") {
    say("Ants did well [f99]. ");
  } else if (mode === "uncited") {
    say("Ants were 12.3% faster. ");
  } else if (mode === "late") {
    say(`${fact("f1")} [f1]. `);
    await wait(100);
    say("Ants always win. And more. ");
  } else if (mode === "optimal") {
    say("Ants are optimal. They always win. ");
  } else if (mode === "endless") {
    while (!closed) {
      say(`${fact("f1")} [f1]. `);
      await wait(100);
    }
  } else {
    for (const word of `${fact("f1")} [f1]. ${fact("f2")} [f2].`.split(/(?= )/)) say(word);
  }
  res.end("data: [DONE]\n\n");
}).listen(9000);
