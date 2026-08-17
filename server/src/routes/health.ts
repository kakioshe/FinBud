export function healthRoute(response: ResponseLike) {
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(
    JSON.stringify({
      status: "ok"
    })
  );
}

type ResponseLike = {
  end: (body?: string) => void;
  writeHead: (statusCode: number, headers: Record<string, string>) => void;
};
