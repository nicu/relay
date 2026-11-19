// Recording a tab's network and console (docs/plans/browser-bridge.md ›
// Network and console): Chrome's Network, Runtime and Log domains through
// the tab's debugger session, kept here until Relay stops the recording and
// builds the HAR (shared/har.ts). Bodies of text responses are kept when
// asked, up to a size; secrets are redacted by Relay, not here.

import type {
  ConsoleLine,
  RecordedRequest,
  Recording,
} from '../../src/shared/har';
import { acquire, onDetached, release } from './debuggee';

/** The most requests a recording keeps; past it, they're counted. */
const MAX_REQUESTS = 3000;
const MAX_CONSOLE = 2000;
/** A response body kept: text up to this, all of them up to the total. */
const MAX_BODY = 512 * 1024;
const MAX_BODIES = 20 * 1024 * 1024;
/** A request body Chrome hands over with the request. */
const MAX_POST_DATA = 64 * 1024;

interface Pending extends RecordedRequest {
  /** Chrome's monotonic seconds when it started. */
  startTs: number;
}

interface Session {
  tabId: number;
  url: string;
  title?: string;
  startedAt: number;
  bodies: boolean;
  requests: Map<string, Pending>;
  done: Pending[];
  /** Headers Chrome sends after the event they belong to (cookies…). */
  extraRequest: Map<string, Record<string, string>>;
  extraResponse: Map<string, Record<string, string>>;
  console: ConsoleLine[];
  waiting: Set<Promise<void>>;
  bodyBytes: number;
  overflow: number;
  ended?: string;
}

const sessions = new Map<number, Session>();

const send = (
  tabId: number,
  method: string,
  params?: Record<string, unknown>,
) => chrome.debugger.sendCommand({ tabId }, method, params);

/** Whether a response's body is text worth keeping (not scripts or styles). */
const textual = (mime: string | undefined) => {
  const type = (mime ?? '').toLowerCase();
  if (type.includes('javascript') || type === 'text/css') return false;
  return (
    type.includes('json') ||
    type.includes('xml') ||
    type.startsWith('text/') ||
    type.includes('x-www-form-urlencoded') ||
    type.includes('graphql')
  );
};

/** Whether the tab is being recorded. */
export const recording = (tabId: number) => sessions.has(tabId);

export async function startRecording(
  tab: { id: number; url?: string; title?: string },
  options: { bodies: boolean },
) {
  if (sessions.has(tab.id))
    throw new Error('This tab is being recorded already.');
  await acquire(tab.id);
  const session: Session = {
    tabId: tab.id,
    url: tab.url ?? '',
    ...(tab.title ? { title: tab.title } : {}),
    startedAt: Date.now(),
    bodies: options.bodies,
    requests: new Map(),
    done: [],
    extraRequest: new Map(),
    extraResponse: new Map(),
    console: [],
    waiting: new Set(),
    bodyBytes: 0,
    overflow: 0,
  };
  sessions.set(tab.id, session);
  try {
    await send(tab.id, 'Network.enable', { maxPostDataSize: MAX_POST_DATA });
    await send(tab.id, 'Runtime.enable');
    await send(tab.id, 'Log.enable');
  } catch (error) {
    sessions.delete(tab.id);
    await release(tab.id);
    throw error;
  }
}

/** Ends the recording: what it holds, its bodies all read. */
export async function stopRecording(tabId: number): Promise<Recording> {
  const session = sessions.get(tabId);
  if (!session) throw new Error('This tab isn’t being recorded.');
  await Promise.allSettled([...session.waiting]);
  sessions.delete(tabId);
  if (!session.ended) {
    for (const domain of ['Network', 'Runtime', 'Log'])
      await send(tabId, `${domain}.disable`).catch(() => undefined);
    await release(tabId);
  }
  const all = [...session.done, ...session.requests.values()];
  const requests = all.map(({ startTs: _start, ...request }) => ({
    ...request,
    requestHeaders: {
      ...request.requestHeaders,
      ...session.extraRequest.get(request.id),
    },
    ...(request.responseHeaders || session.extraResponse.has(request.id)
      ? {
          responseHeaders: {
            ...request.responseHeaders,
            ...session.extraResponse.get(request.id),
          },
        }
      : {}),
  }));
  return {
    url: session.url,
    ...(session.title ? { title: session.title } : {}),
    startedAt: session.startedAt,
    stoppedAt: Date.now(),
    requests,
    console: session.console,
    ...(session.ended ? { ended: session.ended } : {}),
    ...(session.overflow ? { overflow: session.overflow } : {}),
  };
}

onDetached((tabId, reason) => {
  const session = sessions.get(tabId);
  if (!session) return;
  session.ended =
    reason === 'target_closed'
      ? 'The tab closed.'
      : reason === 'canceled_by_user'
        ? 'Chrome’s debugging bar was canceled.'
        : `The debugger left the tab (${reason}).`;
});

// ── Chrome's events ─────────────────────────────────────────────────────

type Headers = Record<string, string>;
interface Response {
  url: string;
  status: number;
  statusText: string;
  headers: Headers;
  mimeType: string;
  protocol?: string;
  remoteIPAddress?: string;
  remotePort?: number;
  timing?: Record<string, number>;
  encodedDataLength?: number;
  fromDiskCache?: boolean;
  fromServiceWorker?: boolean;
  fromPrefetchCache?: boolean;
}

function respond(entry: Pending, response: Response) {
  entry.status = response.status;
  entry.statusText = response.statusText;
  entry.responseHeaders = response.headers;
  entry.mimeType = response.mimeType;
  if (response.protocol) entry.protocol = response.protocol;
  if (response.remoteIPAddress)
    entry.remoteAddress = `${response.remoteIPAddress}${response.remotePort ? `:${response.remotePort}` : ''}`;
  if (response.timing) entry.timing = response.timing;
  if (
    response.fromDiskCache ||
    response.fromServiceWorker ||
    response.fromPrefetchCache
  )
    entry.fromCache = true;
}

function finish(session: Session, id: string, timestamp: number) {
  const entry = session.requests.get(id);
  if (!entry) return null;
  entry.duration = Math.max(0, (timestamp - entry.startTs) * 1000);
  session.requests.delete(id);
  session.done.push(entry);
  return entry;
}

const consoleText = (
  args: { type: string; value?: unknown; description?: string }[],
) =>
  args
    .map((arg) =>
      arg.value !== undefined
        ? typeof arg.value === 'string'
          ? arg.value
          : JSON.stringify(arg.value)
        : (arg.description ?? arg.type),
    )
    .join(' ');

function addLine(session: Session, line: ConsoleLine) {
  if (session.console.length < MAX_CONSOLE) session.console.push(line);
}

chrome.debugger.onEvent.addListener((source, method, raw) => {
  const session = source.tabId !== undefined && sessions.get(source.tabId);
  if (!session) return;
  const params: unknown = raw;
  switch (method) {
    case 'Network.requestWillBeSent': {
      const { requestId, request, timestamp, wallTime, type } = params as {
        requestId: string;
        request: {
          url: string;
          method: string;
          headers: Headers;
          postData?: string;
        };
        timestamp: number;
        wallTime: number;
        type?: string;
        redirectResponse?: Response;
      };
      const redirect = (params as { redirectResponse?: Response })
        .redirectResponse;
      const earlier = session.requests.get(requestId);
      if (redirect && earlier) {
        // The same request id carries on to where it was sent: the hop
        // before is its own entry.
        respond(earlier, redirect);
        earlier.redirectedTo = request.url;
        earlier.id = `${requestId}:${session.done.length}`;
        finish(session, requestId, timestamp);
      }
      if (session.requests.size + session.done.length >= MAX_REQUESTS) {
        session.overflow++;
        return;
      }
      session.requests.set(requestId, {
        id: requestId,
        url: request.url,
        method: request.method,
        type: type ?? 'Other',
        requestHeaders: request.headers,
        ...(request.postData !== undefined
          ? { postData: request.postData }
          : {}),
        startedAt: wallTime * 1000,
        startTs: timestamp,
      });
      return;
    }
    case 'Network.requestWillBeSentExtraInfo': {
      const { requestId, headers } = params as {
        requestId: string;
        headers: Headers;
      };
      session.extraRequest.set(requestId, headers);
      return;
    }
    case 'Network.responseReceivedExtraInfo': {
      const { requestId, headers } = params as {
        requestId: string;
        headers: Headers;
      };
      session.extraResponse.set(requestId, headers);
      return;
    }
    case 'Network.responseReceived': {
      const { requestId, response, type } = params as {
        requestId: string;
        response: Response;
        type?: string;
      };
      const entry = session.requests.get(requestId);
      if (!entry) return;
      respond(entry, response);
      if (type) entry.type = type;
      return;
    }
    case 'Network.loadingFinished': {
      const { requestId, timestamp, encodedDataLength } = params as {
        requestId: string;
        timestamp: number;
        encodedDataLength: number;
      };
      const entry = finish(session, requestId, timestamp);
      if (!entry) return;
      entry.size = encodedDataLength;
      if (
        !session.bodies ||
        !textual(entry.mimeType) ||
        encodedDataLength > MAX_BODY ||
        session.bodyBytes >= MAX_BODIES
      )
        return;
      const read = send(session.tabId, 'Network.getResponseBody', { requestId })
        .then((answer) => {
          const { body, base64Encoded } = answer as {
            body: string;
            base64Encoded: boolean;
          };
          if (
            body.length > MAX_BODY ||
            session.bodyBytes + body.length > MAX_BODIES
          )
            return;
          session.bodyBytes += body.length;
          entry.body = body;
          if (base64Encoded) entry.bodyBase64 = true;
        })
        // Gone already (a navigation, a body Chrome didn't keep).
        .catch(() => undefined);
      session.waiting.add(read);
      void read.finally(() => session.waiting.delete(read));
      return;
    }
    case 'Network.loadingFailed': {
      const { requestId, timestamp, errorText, canceled } = params as {
        requestId: string;
        timestamp: number;
        errorText: string;
        canceled?: boolean;
      };
      const entry = finish(session, requestId, timestamp);
      if (entry) entry.error = canceled ? 'canceled' : errorText;
      return;
    }
    case 'Runtime.consoleAPICalled': {
      const { type, args, timestamp, stackTrace } = params as {
        type: string;
        args: { type: string; value?: unknown; description?: string }[];
        timestamp: number;
        stackTrace?: { callFrames: { url: string; lineNumber: number }[] };
      };
      const frame = stackTrace?.callFrames[0];
      addLine(session, {
        level:
          type === 'error' || type === 'assert'
            ? 'error'
            : type === 'warning'
              ? 'warning'
              : type === 'info'
                ? 'info'
                : type === 'debug'
                  ? 'debug'
                  : 'log',
        text: consoleText(args),
        at: timestamp,
        source: 'console',
        ...(frame?.url ? { url: frame.url, line: frame.lineNumber + 1 } : {}),
      });
      return;
    }
    case 'Runtime.exceptionThrown': {
      const { timestamp, exceptionDetails } = params as {
        timestamp: number;
        exceptionDetails: {
          text: string;
          url?: string;
          lineNumber?: number;
          exception?: { description?: string };
          stackTrace?: {
            callFrames: {
              functionName: string;
              url: string;
              lineNumber: number;
            }[];
          };
        };
      };
      const details = exceptionDetails;
      addLine(session, {
        level: 'error',
        text: details.exception?.description ?? details.text,
        at: timestamp,
        source: 'exception',
        ...(details.url
          ? { url: details.url, line: (details.lineNumber ?? 0) + 1 }
          : {}),
        ...(details.stackTrace
          ? {
              stack: details.stackTrace.callFrames
                .map(
                  (f) =>
                    `${f.functionName || '(anonymous)'} ${f.url}:${f.lineNumber + 1}`,
                )
                .join('\n'),
            }
          : {}),
      });
      return;
    }
    case 'Log.entryAdded': {
      const { entry } = params as {
        entry: {
          source: string;
          level: string;
          text: string;
          timestamp: number;
          url?: string;
          lineNumber?: number;
        };
      };
      addLine(session, {
        level:
          entry.level === 'verbose'
            ? 'debug'
            : (entry.level as ConsoleLine['level']),
        text: entry.text,
        at: entry.timestamp,
        source: entry.source,
        ...(entry.url ? { url: entry.url } : {}),
        ...(entry.lineNumber !== undefined
          ? { line: entry.lineNumber + 1 }
          : {}),
      });
      return;
    }
  }
});
