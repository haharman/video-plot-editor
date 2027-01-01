const EXTENSION = /\.json$/i;

/** What someone typed as a file name, without the extension. */
export const baseName = (typed: string): string => typed.trim().replace(EXTENSION, '').trim();

/** `name` as a file name: the extension is added unless it is already there. */
export const jsonName = (name: string): string => {
  const base = baseName(name);
  return base && `${base}.json`;
};

/** The same, with the characters Windows does not allow replaced. */
export const downloadName = (name: string): string => `${baseName(name).replace(/[\\/:*?"<>|]/g, '_') || 'plot'}.json`;
