import { EventEmitter } from "node:events";
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";

export interface MockReqResOptions {
  method?: string;
  url: string;
  headers?: IncomingHttpHeaders;
  body?: string | Buffer;
  remoteAddress?: string;
}

export interface MockReqRes {
  req: IncomingMessage;
  res: ServerResponse;
  getStatus: () => number;
  getHeader: (name: string) => string | string[] | undefined;
  getText: () => string;
  getJson: () => unknown;
  getBody: () => Buffer;
}

export function createMockReqRes(opts: MockReqResOptions): MockReqRes {
  const req = new EventEmitter() as IncomingMessage & {
    [Symbol.asyncIterator]: () => AsyncGenerator<Buffer, undefined, unknown>;
  };
  req.method = opts.method ?? "GET";
  req.url = opts.url;
  req.headers = { host: "localhost:3000", ...opts.headers };
  req.socket = { remoteAddress: opts.remoteAddress ?? "127.0.0.1" } as IncomingMessage["socket"];
  req[Symbol.asyncIterator] = async function* (): AsyncGenerator<Buffer, undefined, unknown> {
    if (opts.body !== undefined) {
      yield Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(opts.body, "utf8");
    }
  };

  const headersMap = new Map<string, string | string[]>();
  let bodyBuf = Buffer.alloc(0);
  const resObj = {
    statusCode: 200,
    headersSent: false,
    setHeader(name: string, val: string | string[]) {
      headersMap.set(name.toLowerCase(), val);
    },
    getHeader(name: string) {
      return headersMap.get(name.toLowerCase());
    },
    end(chunk?: string | Buffer) {
      if (chunk) {
        bodyBuf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      }
      resObj.headersSent = true;
    },
  };
  const res = resObj as unknown as ServerResponse;

  return {
    req,
    res,
    getStatus: () => res.statusCode,
    getHeader: (name: string) => headersMap.get(name.toLowerCase()),
    getText: () => bodyBuf.toString("utf8"),
    getBody: () => bodyBuf,
    getJson: () => JSON.parse(bodyBuf.toString("utf8")),
  };
}
