const PATHS = {
  video: 'M1.5 3h11v8h-11zM5.5 5.2v3.6L8.8 7z',
  subtitle: 'M2.5 4.300V2.500h9v1.800M7 2.500v9M5.300 11.500h3.400',
  audio: 'M1.800 6v2M4.400 4v6M7 2v10M9.600 4.500v5M12.200 6v2',
  instruction: 'M2 12l.7-2.9L9.6 2.2l2.2 2.2-6.9 6.9z',
  lock: 'M3 6.5h8V12H3zM4.8 6.5V4.4a2.2 2.2 0 014.4 0v2.1',
  unlock: 'M3 6.5h8V12H3zM4.8 6.5V4.4a2.2 2.2 0 014.2-.9',
  duplicate: 'M1.500 3.500h5v7h-5zM10.300 4.800v4.400M8.100 7h4.400',
  copy: 'M5 4.800h7v7.400H5zM9.300 4.800V1.800H2v7.400h3',
  cut: 'M3.900 12.200a1.700 1.700 0 110-3.400 1.700 1.700 0 010 3.400zM10.100 12.200a1.700 1.700 0 110-3.400 1.700 1.700 0 010 3.400zM4.800 9L9.300 1.800M9.200 9L4.700 1.800',
  remove: 'M2.300 3.800h9.400M5.300 3.800V2h3.400v1.800M3.500 3.800l.600 8.400h5.800l.600-8.400M5.900 6.300v3.400M8.100 6.300v3.400',
  check: 'M2.5 7.5l3 3 6-7',
  close: 'M3.5 3.5l7 7M10.5 3.5l-7 7',
  down: 'M3.500 5.500L7 9l3.500-3.500',
  loop: 'M9.500 1.800l2 2-2 2M11.500 3.800H4.500a2.500 2.500 0 00-2.500 2.500v.700M4.500 12.200l-2-2 2-2M2.500 10.200h7a2.500 2.500 0 002.500-2.500V7',
  loopOff: 'M9.500 1.800l2 2-2 2M11.500 3.800H7M2 7.800V6.300q0-.5.200-1M4.500 12.200l-2-2 2-2M2.500 10.200H7M12 6.200v1.500q0 .5-.200 1M2 2l10 10',
  width: 'M1.500 7h11M4.200 4.300L1.500 7l2.700 2.700M9.800 4.300L12.500 7l-2.700 2.700',
  right: 'M5.500 3.500L9 7l-3.500 3.500',
  rewind: 'M2.300 2.300v3.200h3.200M2.600 5.400a4.800 4.800 0 11-.300 2.900',
  robot: 'M2.500 5h9v6.500h-9zM7 5V2.500M6.300 2.300h1.400M5 7.500v1M9 7.500v1M1 7.300v2M13 7.300v2',
  bell: 'M3 10V6.500a4 4 0 018 0V10l1 1H2zM5.800 12.500h2.400',
  question: 'M5 5.200a2 2 0 114 0c0 1.500-2 1.500-2 3M7 11v.100',
  notes: 'M3 1.800h5.500L11 4.300v7.900H3zM5.200 6h3.600M5.200 8.200h3.600M5.200 10.300h2',
  plus: 'M7 2.5v9M2.5 7h9',
  undo: 'M5 3L2.5 5.5 5 8M2.5 5.5h5.7a3 3 0 010 6H5.5',
  redo: 'M9 3l2.5 2.5L9 8M11.500 5.5H5.8a3 3 0 000 6h2.700',
  menu: 'M2.500 4h9M2.500 7h9M2.500 10h9',
  warning: 'M7 2.300l5.200 9.200H1.800zM7 6v2.500M7 9.900v.1',
  sound: 'M1.800 5.300h2.300L7 2.800v8.400L4.100 8.700H1.800zM9 5.200a2.600 2.600 0 010 3.600M10.700 3.600a4.800 4.800 0 010 6.800',
  muted: 'M1.800 5.300h2.300L7 2.800v8.400L4.100 8.700H1.800zM9.300 5.500l3 3M12.300 5.500l-3 3',
  play: 'M4 2.5v9l7-4.5z',
  pause: 'M4.800 3v8M9.200 3v8',
} as const;

/** The app's own mark, from the same icon.png as in the browser tab. */
export const AppIcon = () => <i className="app-icon" aria-hidden="true" />;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 15 }: { name: IconName; size?: number }) {
  return (
    <svg className="ic" viewBox="0 0 14 14" width={size} height={size} aria-hidden="true"
      fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth={name === 'pause' ? 2.4 : 1.3} strokeLinejoin="round" strokeLinecap="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
