import os from 'node:os';

// Restricted hosts may not permit enumeration; that must not prevent serving the app.
export function lanAddresses() {
  try {
    return Object.values(os.networkInterfaces()).flat()
      .filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address);
  } catch {
    return [];
  }
}
