import http from "node:http";
import { handleApiRequest } from "./api/routes.ts";
import { BACKEND_HOST, BACKEND_PORT } from "./core/config.ts";

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PATCH, DELETE, OPTIONS",
  );
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  void handleApiRequest(req, res);
});

server.listen(BACKEND_PORT, BACKEND_HOST, () => {
  console.log(
    `FRIDAY backend listening on http://${BACKEND_HOST}:${BACKEND_PORT}`,
  );
});
