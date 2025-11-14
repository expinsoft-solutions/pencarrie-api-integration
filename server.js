/**
 * cPanel Node.js Startup File
 *
 * This file is used by cPanel's Node.js selector to start your Next.js application.
 * Make sure to:
 * 1. Set Node.js version to 18+ in cPanel
 * 2. Set Application Root to your project directory
 * 3. Set Application URL to your domain/subdomain
 * 4. Set Application Startup File to: server.js
 */

const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "localhost";
const port = process.env.PORT || 3000;

// Create Next.js app
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  createServer(async (req, res) => {
    try {
      const parsedUrl = parse(req.url, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error("Error occurred handling", req.url, err);
      res.statusCode = 500;
      res.end("internal server error");
    }
  }).listen(port, (err) => {
    if (err) throw err;
    console.log(`> Ready on http://${hostname}:${port}`);
  });
});
