import { describe, expect, it, vi } from "vitest";
import { consumeSseStream } from "@/shared/api/sse";

function readerFromChunks(chunks: readonly string[]): ReadableStreamDefaultReader<Uint8Array> {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return stream.getReader();
}

describe("consumeSseStream", () => {
  it("invokes onUnexpectedEof when the stream closes without a terminal event", async () => {
    const events: string[] = [];
    const onUnexpectedEof = vi.fn();

    const sawTerminal = await consumeSseStream(
      readerFromChunks(['event: chunk\ndata: {"delta":"Hello"}\n\n']),
      (parsed) => {
        events.push(parsed.event);
        return undefined;
      },
      { onUnexpectedEof },
    );

    expect(events).toEqual(["chunk"]);
    expect(sawTerminal).toBe(false);
    expect(onUnexpectedEof).toHaveBeenCalledTimes(1);
  });

  it("does not invoke onUnexpectedEof once a callback marks a terminal event handled", async () => {
    const onUnexpectedEof = vi.fn();

    const sawTerminal = await consumeSseStream(
      readerFromChunks([
        'event: chunk\ndata: {"delta":"Hi"}\r\n\r\n',
        'event: done\ndata: {"ok":true}\r\n\r\n',
      ]),
      (parsed) => (parsed.event === "done" ? true : undefined),
      { onUnexpectedEof },
    );

    expect(sawTerminal).toBe(true);
    expect(onUnexpectedEof).not.toHaveBeenCalled();
  });

  it("suppresses onUnexpectedEof when the caller aborted via signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const onUnexpectedEof = vi.fn();

    const sawTerminal = await consumeSseStream(
      readerFromChunks(['event: chunk\ndata: {"delta":"partial"}\n\n']),
      () => undefined,
      { onUnexpectedEof, signal: controller.signal },
    );

    expect(sawTerminal).toBe(false);
    expect(onUnexpectedEof).not.toHaveBeenCalled();
  });
});
