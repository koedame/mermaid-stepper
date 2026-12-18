// JSON-RPC handling for both eras of MCP:
// - modern (2026-07-28): no handshake; every request carries its protocol version and client capabilities in
//   params._meta, mirrored in the MCP-Protocol-Version, Mcp-Method and Mcp-Name headers.
// - legacy (2025-03-26 to 2025-11-25): the client opens with initialize. The server keeps no session, so every
//   request is answered on its own.
// https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning#backward-compatibility
import { callTool, loadCatalog, NotFound, readResource, TOOLS } from './catalog.js';

export const MODERN_VERSIONS = ['2026-07-28'];
export const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

const SERVER_INFO = { name: 'mermaid-stepper', title: 'mermaid-stepper', version: '1.0.0' };
const INSTRUCTIONS =
  'Read-only access to the mermaid-stepper documentation, and a checker for its scripts. mermaid-stepper animates a ' +
  'Mermaid diagram step by step from comment lines that start with "%% @". Use search to find pages, list_pages to ' +
  'browse and get_page to read a page as Markdown; pages are also resources. The skill mermaid-stepper explains how ' +
  'to design a diagram, write its script, put it on a page and check it. Use check_script on the whole Mermaid source ' +
  'before you hand a diagram over: it lists the mistakes of the script with their line numbers (a mistake leaves the ' +
  'diagram static). It cannot see the drawing, so it does not find a node ID the diagram does not have; the page ' +
  'lists those under the diagram. Where the documentation and the library disagree, the library wins.';
const CAPABILITIES = { tools: {}, resources: {}, extensions: { 'io.modelcontextprotocol/skills': {} } };
// Content changes only with a deployment.
const CACHE = { ttlMs: 3600000, cacheScope: 'public' };
const PAGE_SIZE = 100;

const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const META_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities';

export class RpcError extends Error {
  constructor(code, message, { status = 200, data } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
const LEGACY_RESOURCE_NOT_FOUND = -32002;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_PROTOCOL_VERSION = -32022;

export const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export function errorBody(id, error) {
  return {
    jsonrpc: '2.0',
    ...(id !== undefined ? { id } : {}),
    error: { code: error.code, message: error.message, ...(error.data !== undefined ? { data: error.data } : {}) },
  };
}

export function parseError(message) {
  return new RpcError(PARSE_ERROR, message, { status: 400 });
}

export function invalidRequest(message) {
  return new RpcError(INVALID_REQUEST, message, { status: 400 });
}

/** Decodes the Base64 sentinel form `=?base64?...?=` that clients use for header values that are not plain ASCII. */
function decodeHeaderValue(value) {
  const match = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/.exec(value);
  if (!match) return value;
  try {
    const bytes = Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new RpcError(HEADER_MISMATCH, 'Mcp-Name header is not valid Base64-encoded UTF-8', { status: 400 });
  }
}

/** Works out which era a request belongs to and checks the headers that era requires. */
function selectEra(message, headers) {
  const meta = isObject(message.params?._meta) ? message.params._meta : undefined;
  const bodyVersion = meta?.[META_VERSION];
  const headerVersion = headers.get('MCP-Protocol-Version');

  if (message.method === 'initialize') return { era: 'legacy' };

  if (bodyVersion !== undefined) {
    if (typeof bodyVersion !== 'string') throw new RpcError(INVALID_PARAMS, `${META_VERSION} must be a string`, { status: 400 });
    if (headerVersion === null) throw new RpcError(HEADER_MISMATCH, 'MCP-Protocol-Version header is missing', { status: 400 });
    if (headerVersion !== bodyVersion) {
      throw new RpcError(HEADER_MISMATCH, `MCP-Protocol-Version header '${headerVersion}' does not match the body '${bodyVersion}'`, { status: 400 });
    }
    if (!MODERN_VERSIONS.includes(bodyVersion)) {
      throw new RpcError(UNSUPPORTED_PROTOCOL_VERSION, `Unsupported protocol version: ${bodyVersion}`, {
        status: 400,
        data: { supported: MODERN_VERSIONS, requested: bodyVersion },
      });
    }
    if (!isObject(meta[META_CAPABILITIES])) throw new RpcError(INVALID_PARAMS, `${META_CAPABILITIES} is required in _meta`, { status: 400 });
    if (message.id !== undefined) {
      const method = headers.get('Mcp-Method');
      if (method === null) throw new RpcError(HEADER_MISMATCH, 'Mcp-Method header is missing', { status: 400 });
      if (method !== message.method) throw new RpcError(HEADER_MISMATCH, `Mcp-Method header '${method}' does not match the body '${message.method}'`, { status: 400 });
      const nameSource = { 'tools/call': 'name', 'resources/read': 'uri', 'prompts/get': 'name' }[message.method];
      if (nameSource) {
        const raw = headers.get('Mcp-Name');
        if (raw === null) throw new RpcError(HEADER_MISMATCH, 'Mcp-Name header is missing', { status: 400 });
        if (decodeHeaderValue(raw) !== message.params[nameSource]) {
          throw new RpcError(HEADER_MISMATCH, `Mcp-Name header does not match the body ${nameSource}`, { status: 400 });
        }
      }
    }
    return { era: 'modern', version: bodyVersion };
  }

  if (headerVersion !== null && MODERN_VERSIONS.includes(headerVersion)) {
    throw new RpcError(INVALID_PARAMS, `${META_VERSION} is required in params._meta`, { status: 400 });
  }
  if (headerVersion === null || LEGACY_VERSIONS.includes(headerVersion)) return { era: 'legacy', version: headerVersion ?? '2025-03-26' };
  throw new RpcError(UNSUPPORTED_PROTOCOL_VERSION, `Unsupported protocol version: ${headerVersion}`, {
    status: 400,
    data: { supported: [...MODERN_VERSIONS, ...LEGACY_VERSIONS], requested: headerVersion },
  });
}

function paginate(items, cursor) {
  let offset = 0;
  if (cursor !== undefined) {
    if (typeof cursor !== 'string' || cursor.length > 32 || !/^[0-9]+$/.test(cursor)) throw new RpcError(INVALID_PARAMS, 'Invalid cursor');
    offset = Number(cursor);
    if (offset <= 0 || offset >= items.length) throw new RpcError(INVALID_PARAMS, 'Invalid cursor');
  }
  const page = items.slice(offset, offset + PAGE_SIZE);
  const next = offset + PAGE_SIZE < items.length ? { nextCursor: String(offset + PAGE_SIZE) } : {};
  return { page, next };
}

const stringParam = (params, key) => {
  const value = params?.[key];
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) throw new RpcError(INVALID_PARAMS, `params.${key} must be a non-empty string`);
  return value;
};

// Each method: which eras have it, whether its result is cacheable, and the handler.
const METHODS = {
  initialize: {
    eras: ['legacy'],
    handler: async (params) => {
      const requested = params?.protocolVersion;
      return {
        protocolVersion: LEGACY_VERSIONS.includes(requested) ? requested : LEGACY_VERSIONS[0],
        capabilities: CAPABILITIES,
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      };
    },
  },
  ping: { eras: ['legacy'], handler: async () => ({}) },
  'server/discover': {
    eras: ['modern'],
    cacheable: true,
    handler: async () => ({ supportedVersions: MODERN_VERSIONS, capabilities: CAPABILITIES, instructions: INSTRUCTIONS }),
  },
  'tools/list': { cacheable: true, handler: async () => ({ tools: TOOLS }) },
  'tools/call': {
    handler: async (params, env) => {
      const name = stringParam(params, 'name');
      const result = await callTool(env, name, params.arguments);
      if (!result) throw new RpcError(INVALID_PARAMS, `Unknown tool: ${name}`);
      return result;
    },
  },
  'resources/list': {
    cacheable: true,
    handler: async (params, env) => {
      const { page, next } = paginate((await loadCatalog(env)).resources, params?.cursor);
      return { resources: page, ...next };
    },
  },
  'resources/templates/list': { cacheable: true, handler: async () => ({ resourceTemplates: [] }) },
  'resources/read': {
    cacheable: true,
    handler: async (params, env) => ({ contents: [await readResource(env, stringParam(params, 'uri'))] }),
  },
  'skills/list': {
    cacheable: true,
    alwaysCache: true,
    handler: async (params, env) => {
      const { page, next } = paginate((await loadCatalog(env)).skills, params?.cursor);
      return { skills: page, ...next };
    },
  },
  'skills/get': {
    cacheable: true,
    alwaysCache: true,
    handler: async (params, env) => {
      const uri = stringParam(params, 'uri');
      const skill = (await loadCatalog(env)).skills.find((s) => s.uri === uri);
      if (!skill) throw new RpcError(INVALID_PARAMS, `Unknown skill: ${uri}`);
      return { skill };
    },
  },
};

/**
 * Answers one parsed JSON-RPC message. Returns { status, body }; body is null for an accepted notification.
 * `headers` are the HTTP request headers.
 */
export async function handleMessage(message, headers, env) {
  if (!isObject(message)) throw invalidRequest('The body must be a single JSON-RPC request or notification');
  if (message.jsonrpc !== '2.0') throw invalidRequest('jsonrpc must be "2.0"');
  const hasId = Object.hasOwn(message, 'id');
  if (typeof message.method !== 'string') {
    throw invalidRequest(hasId && ('result' in message || 'error' in message) ? 'This endpoint does not take JSON-RPC responses' : 'method must be a string');
  }
  if (hasId && !(typeof message.id === 'string' || (typeof message.id === 'number' && Number.isFinite(message.id)))) {
    throw invalidRequest('id must be a string or a number');
  }
  if (message.params !== undefined && !isObject(message.params)) throw invalidRequest('params must be an object');

  let era;
  try {
    ({ era } = selectEra(message, headers));
  } catch (error) {
    if (error instanceof RpcError) return { status: error.status, body: errorBody(hasId ? message.id : undefined, error) };
    throw error;
  }

  // Notifications (initialized, cancelled and so on) need no answer and change nothing here.
  if (!hasId) return { status: 202, body: null };

  const id = message.id;
  const method = Object.hasOwn(METHODS, message.method) ? METHODS[message.method] : undefined;
  if (!method || (method.eras && !method.eras.includes(era))) {
    return { status: era === 'modern' ? 404 : 200, body: errorBody(id, new RpcError(METHOD_NOT_FOUND, `Method not found: ${message.method}`)) };
  }

  try {
    let result = await method.handler(message.params, env);
    if (era === 'modern') {
      result = { resultType: 'complete', ...result, ...(method.cacheable ? CACHE : {}), _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO } };
    } else if (method.alwaysCache) {
      result = { ...result, ...CACHE };
    }
    return { status: 200, body: { jsonrpc: '2.0', id, result } };
  } catch (error) {
    if (error instanceof NotFound) {
      return { status: 200, body: errorBody(id, new RpcError(era === 'modern' ? INVALID_PARAMS : LEGACY_RESOURCE_NOT_FOUND, error.message)) };
    }
    if (error instanceof RpcError) return { status: error.status, body: errorBody(id, error) };
    console.error(JSON.stringify({ message: 'mcp handler failed', method: message.method, error: String(error?.stack ?? error) }));
    return { status: 500, body: errorBody(id, new RpcError(INTERNAL_ERROR, 'Internal error')) };
  }
}
