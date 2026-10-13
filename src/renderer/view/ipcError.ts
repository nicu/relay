/**
 * A failed bridge call's message without Electron's wrapper: drops
 * "Error invoking remote method 'x': Error: " so only main's reason shows.
 */
export const cleanIpcError = (message: string) =>
  message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '');
