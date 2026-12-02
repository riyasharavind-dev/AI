type LogLevel = "debug" | "info" | "warn" | "error";

export function captionLog(
  level: LogLevel,
  moduleName: string,
  eventName: string,
  details?: Record<string, unknown>,
): void {
  const ts = new Date().toISOString();
  const prefix = `[FRIDAY-CAPTION-DEBUG] [${ts}] [${moduleName}] ${eventName}`;

  if (details) {
    console[level](prefix, details);
  } else {
    console[level](prefix);
  }
}
