const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const project = __dirname;
const server = http.createServer((req, res) => {
  if (
    req.url === "/restart" &&
    req.method === "POST" &&
    req.headers["x-fluxscope"] === encodeURIComponent(project)
  ) {
    res.end("restarting");
    server.close();
    return;
  }
  const file = req.url === "/" ? "index.html" : req.url.slice(1);
  if (file === "samples/first/flux.scp") {
    const sample = path.join(project, "dist", file);
    if (!fs.existsSync(sample)) return res.writeHead(404).end();
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", fs.statSync(sample).size);
    if (req.method === "HEAD") return res.end();
    const stream = fs.createReadStream(sample);
    res.on("close", () => stream.destroy());
    stream.on("error", () => res.destroy());
    stream.pipe(res);
    return;
  }
  if (
    !/^[\w-]+\.(html|js|css)$/.test(file) ||
    !fs.existsSync(path.join(project, "dist", file))
  ) {
    res.writeHead(404).end();
    return;
  }
  res.setHeader(
    "Content-Type",
    { js: "text/javascript", html: "text/html", css: "text/css" }[
      file.split(".")[1]
    ] + "; charset=utf-8",
  );
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-FluxScope", encodeURIComponent(project));
  fs.createReadStream(path.join(project, "dist", file)).pipe(res);
});
const url = "http://127.0.0.1:8361/";
async function start() {
  const id = encodeURIComponent(project);
  try {
    const prior = await fetch(url, {
      signal: AbortSignal.timeout(1200),
      redirect: "error",
    });
    if (prior.headers.get("X-FluxScope") === id) {
      await fetch(url + "restart", {
        method: "POST",
        headers: { "X-FluxScope": id },
        redirect: "error",
      });
    }
  } catch (e) {
    if (e.cause?.code !== "ECONNREFUSED") throw e;
  }
  server.listen(8361, "127.0.0.1", () => {
    console.log("FluxScope running at " + url);
    if (process.platform === "win32" && !process.argv.includes("--headless"))
      require("child_process").spawn("cmd.exe", ["/c", "start", "", url], {
        windowsHide: true,
      });
  });
}
start();
