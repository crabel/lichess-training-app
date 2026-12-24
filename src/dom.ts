type Child = Node | string | false | null | undefined;
type Props = Record<string, unknown>;

/** Kleiner Element-Helfer: Funktionen werden Listener, der Rest Attribute. Text wird nie als HTML gelesen. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, String(v));
  }
  el.append(...children.filter((c): c is Node | string => !!c));
  return el;
}

/** Text mit anklickbaren https-Links */
export const linkify = (text: string): Child[] =>
  text.split(/(https:\/\/\S+)/).map(part =>
    part.startsWith('https://') ? h('a', { href: part, target: '_blank', rel: 'noopener' }, 'ansehen') : part,
  );
