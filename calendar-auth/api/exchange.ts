import { createHandlers } from '../lib/handlers';

function readEnv(): Record<string, string | undefined> {
  return (
    (globalThis as { process?: { env: Record<string, string | undefined> } })
      .process?.env ?? {}
  );
}

export async function POST(request: Request): Promise<Response> {
  return createHandlers(readEnv()).exchange(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return createHandlers(readEnv()).handlePreflight(request);
}
