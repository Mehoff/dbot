import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth/auth";

// auth() is built on first request, so `next build` doesn't need the secrets.
export const GET = (request: Request) => toNextJsHandler(auth()).GET(request);
export const POST = (request: Request) => toNextJsHandler(auth()).POST(request);
