import { healthRoute } from "../routes/health";

export function createApp() {
  return function app(request: RequestLike, response: ResponseLike) {
    if (request.url === "/health") {
      healthRoute(response);
      return;
    }

    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "Not found" }));
  };
}

type RequestLike = {
  url?: string;
};

type ResponseLike = {
  end: (body?: string) => void;
  writeHead: (statusCode: number, headers: Record<string, string>) => void;
};
