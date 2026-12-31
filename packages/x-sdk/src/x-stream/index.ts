/**
 * @description default separator for {@link splitStream}
 */
const DEFAULT_STREAM_SEPARATOR = "\n\n";
/**
 * @description Default separator for {@link splitPart}
 * @example "event: delta\ndata: {\"key\": \"value\"}"
 */
const DEFAULT_PART_SEPARATOR = "\n";
/**
 * @description Default separator for key value, A colon (`:`) is used to separate keys from values
 * @example "event: delta"
 */
const DEFAULT_KV_SEPARATOR = ":";

/**
 * Check if a string is not empty or only contains whitespace characters
 */
const isValidString = (str: string) => (str ?? "").trim() !== "";

/**
 * @description A TransformStream inst that splits a stream into parts based on {@link DEFAULT_STREAM_SEPARATOR}
 * @example
 *
 * `event: delta
 * data: { content: 'hello' }
 *
 * event: delta
 * data: { key: 'world!' }
 *
 * `
 */
function splitStream(streamSeparator = DEFAULT_STREAM_SEPARATOR) {
  // Buffer to store incomplete data chunks between transformations
  let buffer = "";
  const sepLen = streamSeparator.length;

  return new TransformStream<string, string>({
    transform(streamChunk, controller) {
      if (!streamChunk) return;
      const searchStart = Math.max(0, buffer.length - sepLen + 1);
      buffer += streamChunk;

      if (sepLen === 0) {
        return;
      }

      let start = 0;
      let sepIndex = buffer.indexOf(streamSeparator, searchStart);
      while (sepIndex !== -1) {
        const part = buffer.slice(start, sepIndex);
        if (isValidString(part)) {
          controller.enqueue(part);
        }
        start = sepIndex + sepLen;
        sepIndex = buffer.indexOf(streamSeparator, start);
      }

      if (start > 0) {
        buffer = buffer.slice(start);
      }
    },
    flush(controller) {
      // If there's any remaining data in the buffer, enqueue it as the final part
      if (isValidString(buffer)) {
        controller.enqueue(buffer);
      }
    },
  });
}

/**
 * @link https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events#fields
 */
export type SSEFields = "data" | "event" | "id" | "retry";

/**
 * @example
 * const sseObject = {
 *    event: 'delta',
 *    data: '{ key: "world!" }',
 * };
 */
export type SSEOutput = Partial<Record<SSEFields, any>>;

export interface JSONOutPut extends Partial<Record<SSEFields, any>> {
  success: boolean;
  message?: string;
  name?: string;
}

/**
 * @description A TransformStream inst that transforms a part string into {@link SSEOutput}
 * @example part string
 *
 * "event: delta\ndata: { key: 'world!' }\n"
 *
 * @link https://developer.mozilla.org/en-US/docs/Web/API/EventSource
 *
 * When handling responses with `Content-Type: text/event-stream`, the following standard practices are commonly observed:
 * - Double newline characters (`\n\n`) are used to separate individual events.
 * - Single newline characters (`\n`) are employed to separate line within an event.
 */
function splitPart(
  partSeparator = DEFAULT_PART_SEPARATOR,
  kvSeparator = DEFAULT_KV_SEPARATOR,
) {
  return new TransformStream<string, SSEOutput>({
    transform(partChunk, controller) {
      // Split the chunk into key-value pairs using the partSeparator
      const lines = partChunk.split(partSeparator);
      const sseEvent: SSEOutput = {};
      let hasFields = false;

      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        const separatorIndex = line.indexOf(kvSeparator);

        if (separatorIndex === -1) {
          console.warn(
            `The key-value separator "${kvSeparator}" is not found in the sse line: ${line} !`,
          );
          continue;
        }

        // Extract the key from the beginning of the line up to the separator
        const key = line.slice(0, separatorIndex).trim();

        // The colon is used for comment lines, skip directly
        if (!isValidString(key)) continue;

        // Extract the value from the line after the separator
        const value = line.slice(separatorIndex + 1).trim();

        sseEvent[key as SSEFields] = value;
        hasFields = true;
      }

      if (!hasFields) return;

      // Enqueue the assembled SSE event object
      controller.enqueue(sseEvent);
    },
  });
}

export interface XStreamOptions<Output> {
  /**
   * @description Readable stream of binary data
   * @link https://developer.mozilla.org/en-US/docs/Web/API/ReadableStream
   */
  readableStream: ReadableStream<Uint8Array>;

  /**
   * @description Support customizable transformStream to transform streams
   * @default sseTransformStream
   * @link https://developer.mozilla.org/en-US/docs/Web/API/TransformStream
   */
  transformStream?: TransformStream<string, Output>;
  /**
   * @description Separator for stream data parsing
   */
  streamSeparator?: string;
  /**
   * @description Separator for different parts within the stream
   */
  partSeparator?: string;
  /**
   * @description Separator for key-value pairs in the stream data
   */
  kvSeparator?: string;
}

export type XReadableStream<R = SSEOutput> = ReadableStream<R> &
  AsyncGenerator<R>;

function createDecoderStream() {
  if (typeof TextDecoderStream !== "undefined") {
    return new TextDecoderStream();
  }

  const decoder = new TextDecoder("utf-8");
  return new TransformStream({
    transform(chunk, controller) {
      controller.enqueue(decoder.decode(chunk, { stream: true }));
    },
    flush(controller) {
      controller.enqueue(decoder.decode());
    },
  });
}

/**
 * @description Transform Uint8Array binary stream to {@link SSEOutput} by default
 * @warning The `XStream` only support the `utf-8` encoding. More encoding support maybe in the future.
 */
function XStream<Output = SSEOutput>(options: XStreamOptions<Output>) {
  const {
    readableStream,
    transformStream,
    streamSeparator,
    partSeparator,
    kvSeparator,
  } = options;

  if (!(readableStream instanceof ReadableStream)) {
    throw new Error(
      "The options.readableStream must be an instance of ReadableStream.",
    );
  }

  // Default encoding is `utf-8`
  const decoderStream = createDecoderStream();

  const stream = (
    transformStream
      ? readableStream
          .pipeThrough(decoderStream as TransformStream<Uint8Array, string>)
          .pipeThrough(transformStream)
      : readableStream
          .pipeThrough(decoderStream as TransformStream<Uint8Array, string>)
          .pipeThrough(splitStream(streamSeparator))
          .pipeThrough(splitPart(partSeparator, kvSeparator))
  ) as XReadableStream<Output>;

  /** support async iterator */
  // @ts-ignore ReadableStream async iterator signature conflicts with AsyncGenerator in this cross-runtime typing.
  stream[Symbol.asyncIterator] = async function* () {
    const reader = this.getReader();
    let completed = false;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          completed = true;
          break;
        }

        if (!value) continue;

        // Transformed data through all transform pipes
        yield value;
      }
    } finally {
      if (!completed) {
        try {
          await reader.cancel();
        } catch {
          // Cancellation must not replace the consumer's original error.
        }
      }

      reader.releaseLock();
    }
  };

  return stream;
}

export default XStream;
