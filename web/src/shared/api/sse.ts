export interface ParsedSseBlock {
  event: string;
  data: unknown;
}

export function parseSseBlock(block: string): ParsedSseBlock | null {
  const lines = block.split("\n");
  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("event:")) {
      eventName = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trim());
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  const rawData = dataLines.join("\n");
  try {
    return { event: eventName, data: JSON.parse(rawData) };
  } catch {
    return { event: eventName, data: rawData };
  }
}

export interface ConsumeSseOptions {
  /** Called if the stream reaches EOF without `onEvent` returning `true` for a terminal event and `signal` is not aborted. */
  onUnexpectedEof: () => void;
  signal?: AbortSignal;
}

export async function consumeSseStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  /** Return `true` when a valid terminal event (e.g. `done` or `error`) is handled. */
  onEvent: (parsed: ParsedSseBlock) => boolean | undefined,
  options: ConsumeSseOptions,
): Promise<boolean> {
  const decoder = new TextDecoder();
  let buffer = "";
  let sawTerminalEvent = false;

  const dispatchBlock = (rawBlock: string) => {
    const trimmed = rawBlock.trim();
    if (!trimmed) {
      return;
    }
    const parsed = parseSseBlock(trimmed);
    if (parsed && onEvent(parsed) === true) {
      sawTerminalEvent = true;
    }
  };

  const flushCompleteBlocks = () => {
    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex !== -1) {
      const block = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      dispatchBlock(block);
      separatorIndex = buffer.indexOf("\n\n");
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }

    // Concatenate before normalizing CRLF so a \r\n pair split across TCP chunks
    // (e.g. "\r\n\r" + "\n") resolves to "\n\n" without dropping the event separator.
    buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll("\r\n", "\n");
    flushCompleteBlocks();
  }

  buffer = (buffer + decoder.decode()).replaceAll("\r\n", "\n").replaceAll("\r", "\n");
  flushCompleteBlocks();
  if (buffer.trim().length > 0) {
    dispatchBlock(buffer);
  }

  if (!sawTerminalEvent && !options.signal?.aborted) {
    options.onUnexpectedEof();
  }

  return sawTerminalEvent;
}
