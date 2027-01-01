import type { Quality } from '../core/schema.ts';
import { useApp, useEditorState } from './context.ts';
import { Dropdown } from './Dropdown.tsx';
import { Icon } from './icons.tsx';

/** The version on screen. Clicking it unfolds all of them, the newest first. */
export function Versions({ onView }: { onView: (version: number | null) => void }) {
  const { words } = useApp();
  const { draft, viewing, pending, pendingPlot } = useEditorState();
  const shown = viewing?.version ?? draft.version;
  const earlier = [...draft.renders].sort((a, b) => b.version - a.version);
  const quality = (of: Quality | undefined) => of && words.quality[of];

  return (
    <Dropdown className="versions" button="version" label={words.chooseVersion} title={words.chooseVersion}
      face={<>V{shown}{viewing && <em> View only</em>}<Icon name="down" size={10} /></>}>
      {(close) => {
        const row = (version: number, note: string, target: number | null) => (
          <button key={version} className="row" role="menuitemradio" aria-checked={version === shown} onClick={() => { close(); onView(target); }}>
            <span className="tick">{version === shown && <Icon name="check" size={12} />}</span>
            <span>V{version}{target !== null && <em> View only</em>}</span>
            <small>{note}</small>
          </button>
        );
        return (
          <>
            {row(draft.version, '', null)}
            {pending !== null && row(pending, [quality(pendingPlot?.quality), words.noVideoYet].filter(Boolean).join(' · '), pending)}
            {earlier.map((render) => row(render.version, [quality(render.quality), render.note].filter(Boolean).join(' · '), render.version))}
          </>
        );
      }}
    </Dropdown>
  );
}
