import { useEffect, useRef, useState } from 'preact/hooks';

export interface MenuItem {
  label: string;
  onSelect: () => void;
}

export interface MenuGroup {
  title: string;
  items: MenuItem[];
}

/** The ☰ button with its drop-down list in the title bar */
export function Menu({ groups }: { groups: MenuGroup[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div class="menu" ref={root}>
      <button
        class="icon"
        aria-label="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        ☰
      </button>
      {open && (
        <div class="menu-list" role="menu">
          {groups.map((g) => (
            <div key={g.title} class="menu-group" role="group" aria-label={g.title}>
              <div class="menu-title" aria-hidden="true">
                {g.title}
              </div>
              {g.items.map((i) => (
                <button
                  key={i.label}
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    i.onSelect();
                  }}
                >
                  {i.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
