import { createServer } from "node:http";
import { createApp } from "./app/createApp";

const port = Number(process.env.PORT ?? 3001);
const app = createApp();

const server = createServer(app);

server.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
