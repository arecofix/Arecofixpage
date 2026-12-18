// Servicio principal (router) de edge-runtime.
// Enruta cada request a la función hermana correspondiente usando
// EdgeRuntime.userWorkers.create, replicando el patrón del CLI de Supabase.
// Si la ruta no corresponde a ninguna función responde 404 JSON.

interface UserWorker {
  fetch(request: Request): Promise<Response>;
}

interface EdgeRuntimeApi {
  applySupabaseTag(request: Request, forwarded: Request): void;
  userWorkers: {
    create(options: UserWorkerCreateOptions): Promise<UserWorker>;
  };
}

interface UserWorkerCreateOptions {
  servicePath: string;
  envVars: [string, string][];
  noModuleCache: boolean;
  noNpm?: boolean;
  forceCreate: boolean;
  allowRemoteModules: boolean;
  customModuleRoot: string;
  maybeEntrypoint?: string;
  memoryLimitMb?: number;
  workerTimeoutMs?: number;
  cpuTimeSoftLimitMs?: number;
  cpuTimeHardLimitMs?: number;
  context: {
    useReadSyncFileAPI: boolean;
    importMapPath?: string;
  };
  staticPatterns: string[];
}

interface DenoStatResult {
  isFile: boolean;
}

interface DenoStatApi {
  stat(path: string): Promise<DenoStatResult>;
}

declare const EdgeRuntime: EdgeRuntimeApi;

const FUNCTIONS_ROOT = "/home/deno/functions";
const IMPORT_MAP_PATH = `${FUNCTIONS_ROOT}/import_map.json`;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const WORKER_TIMEOUT_MS = 400_000;

// Cache de workers por slug: reutiliza el worker activo entre requests.
const workers = new Map<string, Promise<UserWorker>>();

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function notFoundResponse(pathname: string): Response {
  return jsonResponse({
    error: "Function not found",
    path: pathname,
    hint: "usa /functions/v1/<nombre>",
  }, 404);
}

/**
 * Extrae el slug de la función desde la ruta.
 * Kong (strip_path) entrega `/send-whatsapp`; también se tolera
 * el prefijo completo `/functions/v1/send-whatsapp` para pruebas directas.
 */
function extractSlug(pathname: string): string | null {
  let rest = pathname;
  if (rest.startsWith("/functions/v1/")) {
    rest = rest.slice("/functions/v1/".length);
  } else if (rest === "/functions/v1") {
    return null;
  }
  rest = rest.replace(/^\/+/, "");
  const [slug] = rest.split("/");
  if (!slug || slug === "main" || !SLUG_PATTERN.test(slug)) {
    return null;
  }
  return slug;
}

async function functionExists(slug: string): Promise<boolean> {
  const denoGlobal = (globalThis as unknown as { Deno?: DenoStatApi }).Deno;
  if (!denoGlobal || typeof denoGlobal.stat !== "function") {
    return true;
  }
  try {
    const info = await denoGlobal.stat(`${FUNCTIONS_ROOT}/${slug}/index.ts`);
    return info.isFile;
  } catch {
    return false;
  }
}

async function getWorker(slug: string): Promise<UserWorker> {
  const existing = workers.get(slug);
  if (existing) {
    return existing;
  }

  const creating = EdgeRuntime.userWorkers.create({
    servicePath: `${FUNCTIONS_ROOT}/${slug}`,
    envVars: Object.entries(Deno.env.toObject()),
    noModuleCache: false,
    noNpm: true,
    forceCreate: false,
    allowRemoteModules: true,
    customModuleRoot: "",
    maybeEntrypoint: `file://${FUNCTIONS_ROOT}/${slug}/index.ts`,
    memoryLimitMb: 256,
    workerTimeoutMs: WORKER_TIMEOUT_MS,
    cpuTimeSoftLimitMs: 1000,
    cpuTimeHardLimitMs: 2000,
    context: {
      useReadSyncFileAPI: true,
      importMapPath: IMPORT_MAP_PATH,
    },
    staticPatterns: [],
  }).catch((error: unknown) => {
    // Si falla el arranque, no dejar cacheada la promesa fallida.
    workers.delete(slug);
    throw error;
  });

  workers.set(slug, creating);
  return await creating;
}

Deno.serve(async (request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const slug = extractSlug(url.pathname);
  if (!slug) {
    return notFoundResponse(url.pathname);
  }

  if (!(await functionExists(slug))) {
    return notFoundResponse(url.pathname);
  }

  try {
    const worker = await getWorker(slug);
    // El request original conserva el supabase tag que exige worker.fetch.
    return await worker.fetch(request);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[router] error invocando ${slug}:`, message);
    if (message.includes("could not find an appropriate entrypoint") || message.includes("entrypoint")) {
      return notFoundResponse(url.pathname);
    }
    return jsonResponse({
      error: "Function execution failed",
      path: url.pathname,
      detail: message,
    }, 502);
  }
});
